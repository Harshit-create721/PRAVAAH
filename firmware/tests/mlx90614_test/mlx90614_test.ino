/*
 * GY-906 (MLX90614) health check on ESP32.
 *
 * No external library: talks raw SMBus over Wire so a failure points at the
 * wiring or the sensor, not at a library version. Verifies in four stages:
 *   1. I2C bus scan            -> is anything ACKing at all?
 *   2. EEPROM address readback -> is the thing at 0x5A really an MLX90614?
 *   3. PEC (CRC-8) check       -> is the data arriving intact?
 *   4. Plausibility check      -> are the temperatures physically sane?
 *
 * Wiring (ESP32 DevKit V1):
 *   GY-906 VIN -> 3V3      GY-906 SDA -> GPIO21
 *   GY-906 GND -> GND      GY-906 SCL -> GPIO22
 */

#include <Wire.h>

static const uint8_t MLX_ADDR   = 0x5A;  // factory default
static const uint8_t REG_TA     = 0x06;  // ambient (die) temperature
static const uint8_t REG_TOBJ1  = 0x07;  // object temperature, field of view 1
static const uint8_t REG_EE_ADDR = 0x2E; // EEPROM copy of the SMBus address

static const int PIN_SDA = 21;
static const int PIN_SCL = 22;

// MLX90614 caps SMBus at 100 kHz. Faster clocks give silent corruption, not errors.
static const uint32_t I2C_HZ = 100000;

// SMBus PEC: CRC-8, polynomial x^8 + x^2 + x + 1 (0x07), init 0.
static uint8_t crc8(const uint8_t *data, size_t len) {
  uint8_t crc = 0;
  for (size_t i = 0; i < len; i++) {
    crc ^= data[i];
    for (uint8_t bit = 0; bit < 8; bit++) {
      crc = (crc & 0x80) ? (uint8_t)((crc << 1) ^ 0x07) : (uint8_t)(crc << 1);
    }
  }
  return crc;
}

// Out-params rather than a return struct: the .ino preprocessor hoists function
// prototypes above every type declared in the sketch, so a struct return type
// would not compile without splitting this into a header.
// Returns true if the transaction completed; *pecOk reports checksum validity.
static bool mlxRead(uint8_t reg, uint16_t *raw, bool *pecOk) {
  *raw   = 0;
  *pecOk = false;

  Wire.beginTransmission(MLX_ADDR);
  Wire.write(reg);
  // false = repeated START, which SMBus reads require. A STOP here makes the
  // MLX90614 return stale or garbage data instead of the register asked for.
  if (Wire.endTransmission(false) != 0) return false;

  if (Wire.requestFrom((int)MLX_ADDR, 3) != 3) return false;
  uint8_t lsb = Wire.read();
  uint8_t msb = Wire.read();
  uint8_t pec = Wire.read();

  const uint8_t frame[5] = {
    (uint8_t)(MLX_ADDR << 1), reg, (uint8_t)((MLX_ADDR << 1) | 1), lsb, msb
  };
  *pecOk = (crc8(frame, sizeof(frame)) == pec);
  *raw   = ((uint16_t)msb << 8) | lsb;
  return true;
}

// Datasheet scaling: 0.02 K per LSB, offset to Celsius.
static float toCelsius(uint16_t raw) { return raw * 0.02f - 273.15f; }

static int scanBus() {
  int found = 0;
  Serial.println("[1/4] I2C bus scan");
  for (uint8_t addr = 0x08; addr < 0x78; addr++) {
    Wire.beginTransmission(addr);
    if (Wire.endTransmission() == 0) {
      Serial.printf("      device at 0x%02X%s\n", addr,
                    addr == MLX_ADDR ? "  <- MLX90614" : "");
      found++;
    }
  }
  if (found == 0) Serial.println("      none");
  return found;
}

static bool selfTest() {
  if (scanBus() == 0) {
    Serial.println("FAIL: no I2C devices responded.");
    Serial.println("  - VIN on 3V3 and GND actually connected?");
    Serial.println("  - SDA->GPIO21, SCL->GPIO22 (not swapped)?");
    Serial.println("  - GY-906 has onboard pull-ups; a bad jumper is the usual cause.");
    return false;
  }

  Serial.println("[2/4] Identity: EEPROM SMBus address");
  uint16_t idRaw; bool idPec;
  if (!mlxRead(REG_EE_ADDR, &idRaw, &idPec)) {
    Serial.println("FAIL: something ACKed but would not answer a register read.");
    return false;
  }
  uint8_t storedAddr = idRaw & 0xFF;
  Serial.printf("      EEPROM reports 0x%02X (raw 0x%04X)\n", storedAddr, idRaw);
  if (storedAddr != MLX_ADDR) {
    Serial.println("      NOTE: does not match 0x5A - possibly not an MLX90614.");
  }

  Serial.println("[3/4] Temperature registers + PEC");
  uint16_t taRaw, tobjRaw;
  bool taPec, tobjPec;
  if (!mlxRead(REG_TA, &taRaw, &taPec) || !mlxRead(REG_TOBJ1, &tobjRaw, &tobjPec)) {
    Serial.println("FAIL: temperature register read did not complete.");
    return false;
  }
  Serial.printf("      Ta   raw=0x%04X pec=%s\n", taRaw,   taPec   ? "OK" : "BAD");
  Serial.printf("      Tobj raw=0x%04X pec=%s\n", tobjRaw, tobjPec ? "OK" : "BAD");
  if (!taPec || !tobjPec) {
    Serial.println("FAIL: checksum mismatch - data is corrupted in transit.");
    Serial.println("  - shorten the jumper wires, or drop the I2C clock.");
    return false;
  }
  // Bit 15 set is the sensor's own error flag, not a valid temperature.
  if (tobjRaw & 0x8000) {
    Serial.println("FAIL: sensor raised its error flag on the object channel.");
    return false;
  }

  Serial.println("[4/4] Plausibility");
  float taC = toCelsius(taRaw), tobjC = toCelsius(tobjRaw);
  Serial.printf("      ambient %.2f C, object %.2f C\n", taC, tobjC);
  if (taC < -20.0f || taC > 80.0f) {
    Serial.println("FAIL: ambient temperature is not a plausible room reading.");
    return false;
  }

  Serial.println();
  Serial.println("SELFTEST PASS - sensor is alive and returning valid data.");
  return true;
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println();
  Serial.println("=== GY-906 / MLX90614 self test ===");

  Wire.begin(PIN_SDA, PIN_SCL, I2C_HZ);
  delay(100);  // MLX90614 needs a moment after power-up before it answers.

  bool pass = selfTest();
  Serial.println(pass ? "READY" : "READY (self test failed, see above)");
  Serial.println();
  Serial.println("Streaming - wave your hand in front of the lens, object temp should climb.");
}

void loop() {
  uint16_t taRaw, tobjRaw;
  bool taPec, tobjPec;
  bool ok = mlxRead(REG_TA, &taRaw, &taPec) && mlxRead(REG_TOBJ1, &tobjRaw, &tobjPec);

  if (ok && taPec && tobjPec) {
    Serial.printf("ambient %6.2f C   object %6.2f C\n",
                  toCelsius(taRaw), toCelsius(tobjRaw));
    delay(500);
    return;
  }

  // Re-run the full diagnostic on failure. The boot-time run scrolls past before
  // a monitor can attach, so repeating it here is what makes the failure visible.
  Serial.println();
  Serial.println("--- read failed, re-running diagnostic ---");
  selfTest();
  delay(3000);
}

/*
 * ADXL345 (GY-291) vibration detector on ESP32.
 *
 * Prints "VIBRATION DETECTED" while the board is being shaken and
 * "no vibration detected" while it is at rest.
 *
 * How it decides: it watches the magnitude |a| = sqrt(x^2+y^2+z^2), not the
 * individual axes. At rest that equals gravity regardless of orientation, so
 * tilting or re-mounting the board does NOT trip it -- only real acceleration
 * does. The resting value is measured at boot instead of assumed to be 1.000 g,
 * because every ADXL345 carries a few percent of offset error.
 *
 * Wiring (ESP32 DevKit V1):
 *   VCC -> 3V3      SDA -> GPIO21
 *   GND -> GND      SCL -> GPIO22
 *   CS  -> 3V3   <-- REQUIRED. CS low/floating puts the chip in SPI mode and
 *                    I2C goes dead.
 *   SDO -> GND      (address 0x53; SDO high gives 0x1D instead)
 */

#include <Wire.h>

static const uint8_t ADDR_SDO_LOW  = 0x53;
static const uint8_t ADDR_SDO_HIGH = 0x1D;

static const uint8_t REG_DEVID       = 0x00;  // always reads 0xE5
static const uint8_t REG_BW_RATE     = 0x2C;
static const uint8_t REG_POWER_CTL   = 0x2D;
static const uint8_t REG_DATA_FORMAT = 0x31;
static const uint8_t REG_DATAX0      = 0x32;

static const uint8_t DEVID_EXPECTED = 0xE5;

static const int PIN_SDA = 21;
static const int PIN_SCL = 22;
static const uint32_t I2C_HZ = 100000;

// FULL_RES holds 4 mg/LSB at every range, so this constant never changes.
static const float LSB_PER_G = 256.0f;

// --- Tuning -----------------------------------------------------------------
// Deviation from the resting magnitude that counts as vibration. Lower = more
// sensitive. 0.15 g ignores desk bumps but catches a deliberate shake.
static const float VIBRATION_THRESHOLD_G = 0.15f;
// How often a verdict is printed. Also the window the peak is measured over.
static const uint32_t WINDOW_MS = 300;
// Keep reporting "detected" this long after the last spike, so a shake reads as
// one continuous event instead of flickering between the shake's zero crossings.
static const uint32_t HOLD_MS = 700;
static const uint32_t SAMPLE_INTERVAL_MS = 20;  // 50 Hz
// ----------------------------------------------------------------------------

static uint8_t g_addr = ADDR_SDO_LOW;
static float   g_restingMag = 1.0f;   // measured at boot

static bool writeReg(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(g_addr);
  Wire.write(reg);
  Wire.write(val);
  return Wire.endTransmission() == 0;
}

static bool readRegs(uint8_t reg, uint8_t *buf, uint8_t n) {
  Wire.beginTransmission(g_addr);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;  // repeated START
  if (Wire.requestFrom((int)g_addr, (int)n) != n) return false;
  for (uint8_t i = 0; i < n; i++) buf[i] = Wire.read();
  return true;
}

static bool readAccel(float *gx, float *gy, float *gz) {
  uint8_t b[6];
  if (!readRegs(REG_DATAX0, b, 6)) return false;
  *gx = (int16_t)((b[1] << 8) | b[0]) / LSB_PER_G;
  *gy = (int16_t)((b[3] << 8) | b[2]) / LSB_PER_G;
  *gz = (int16_t)((b[5] << 8) | b[4]) / LSB_PER_G;
  return true;
}

static bool readMagnitude(float *mag) {
  float gx, gy, gz;
  if (!readAccel(&gx, &gy, &gz)) return false;
  *mag = sqrtf(gx * gx + gy * gy + gz * gz);
  return true;
}

static bool probeAddr(uint8_t addr) {
  Wire.beginTransmission(addr);
  return Wire.endTransmission() == 0;
}

static int scanBus() {
  int found = 0;
  Serial.println("[1/4] I2C bus scan");
  for (uint8_t addr = 0x08; addr < 0x78; addr++) {
    if (!probeAddr(addr)) continue;
    const char *tag = "";
    if (addr == ADDR_SDO_LOW)  tag = "  <- ADXL345 (SDO low)";
    if (addr == ADDR_SDO_HIGH) tag = "  <- ADXL345 (SDO high)";
    Serial.printf("      device at 0x%02X%s\n", addr, tag);
    found++;
  }
  if (found == 0) Serial.println("      none");
  return found;
}

static bool selfTest() {
  if (scanBus() == 0) {
    Serial.println("FAIL: no I2C devices responded.");
    Serial.println("  - CS tied to 3V3? Floating CS = SPI mode = silent I2C.");
    Serial.println("  - VCC on 3V3 and GND actually connected?");
    Serial.println("  - SDA->GPIO21, SCL->GPIO22 (not swapped)?");
    return false;
  }

  if (probeAddr(ADDR_SDO_LOW))       g_addr = ADDR_SDO_LOW;
  else if (probeAddr(ADDR_SDO_HIGH)) g_addr = ADDR_SDO_HIGH;
  else {
    Serial.println("FAIL: something is on the bus, but not at 0x53 or 0x1D.");
    return false;
  }
  Serial.printf("      using address 0x%02X\n", g_addr);

  Serial.println("[2/4] Identity: DEVID register");
  uint8_t devid = 0;
  if (!readRegs(REG_DEVID, &devid, 1)) {
    Serial.println("FAIL: it ACKed its address but would not answer a register read.");
    return false;
  }
  Serial.printf("      DEVID = 0x%02X (expected 0x%02X)\n", devid, DEVID_EXPECTED);
  if (devid != DEVID_EXPECTED) {
    Serial.println("FAIL: wrong DEVID - this chip is not an ADXL345.");
    return false;
  }

  Serial.println("[3/4] Leaving standby");
  // 0x0A = FULL_RES | +/-8g. A hard shake exceeds 2 g and would clip the range
  // the plain self-test used, flattening exactly the peaks we need to measure.
  bool cfgOk = writeReg(REG_DATA_FORMAT, 0x0A)
            && writeReg(REG_BW_RATE, 0x0A)     // 100 Hz output
            && writeReg(REG_POWER_CTL, 0x08);  // Measure
  if (!cfgOk) {
    Serial.println("FAIL: configuration writes were not acknowledged.");
    return false;
  }
  delay(50);

  float mag;
  if (!readMagnitude(&mag)) {
    Serial.println("FAIL: could not read the data registers.");
    return false;
  }

  Serial.println("[4/4] Gravity magnitude");
  Serial.printf("      |a| = %.3f g (expect ~1.00 while stationary)\n", mag);
  if (mag < 0.05f) {
    Serial.println("FAIL: reads ~0 g. Sensor is in standby or the data is frozen.");
    return false;
  }
  if (mag < 0.75f || mag > 1.25f) {
    Serial.println("FAIL: magnitude is off. Hold it still and reset.");
    return false;
  }

  Serial.println("      PASS - accelerometer is alive.");
  return true;
}

// Average |a| while the board sits still. Using the measured value rather than
// a hardcoded 1.000 g keeps the threshold honest on a part with offset error.
static void calibrateResting() {
  Serial.println();
  Serial.println("Calibrating - keep the board STILL for 2 seconds...");
  const int samples = 100;
  float sum = 0.0f;
  int taken = 0;
  for (int i = 0; i < samples; i++) {
    float mag;
    if (readMagnitude(&mag)) { sum += mag; taken++; }
    delay(20);
  }
  if (taken > 0) g_restingMag = sum / taken;
  Serial.printf("Resting magnitude = %.3f g\n", g_restingMag);
  Serial.printf("Will report vibration above %.2f g of deviation.\n",
                VIBRATION_THRESHOLD_G);
  Serial.println();
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println();
  Serial.println("=== ADXL345 vibration detector ===");

  Wire.begin(PIN_SDA, PIN_SCL, I2C_HZ);
  delay(100);

  if (selfTest()) {
    calibrateResting();
    Serial.println("Shake the board to trigger detection.");
    Serial.println();
  } else {
    Serial.println("Self test failed - see above.");
  }
}

void loop() {
  static uint32_t windowStart = 0;
  static uint32_t lastTrigger = 0;
  static float    peakDev     = 0.0f;

  float mag;
  if (!readMagnitude(&mag)) {
    Serial.println();
    Serial.println("--- read failed, re-running diagnostic ---");
    selfTest();
    delay(3000);
    return;
  }

  // Deviation from rest, so steady tilt reads zero and only real acceleration
  // registers.
  float dev = fabsf(mag - g_restingMag);
  if (dev > peakDev) peakDev = dev;

  uint32_t now = millis();
  if (dev > VIBRATION_THRESHOLD_G) lastTrigger = now;

  if (now - windowStart >= WINDOW_MS) {
    bool shaking = (lastTrigger != 0) && (now - lastTrigger < HOLD_MS);
    if (shaking) {
      Serial.printf("VIBRATION DETECTED     (peak %.2f g)\n", peakDev);
    } else {
      Serial.printf("no vibration detected  (peak %.2f g)\n", peakDev);
    }
    windowStart = now;
    peakDev = 0.0f;
  }

  delay(SAMPLE_INTERVAL_MS);
}

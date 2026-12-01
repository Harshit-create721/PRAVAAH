/*
 * A3144 Hall switch -> magnet detector on ESP32.
 *
 * Wiring:  VCC -> 3V3   GND -> GND   OUT -> GPIO27
 *
 * Polarity is LEARNED at boot rather than hardcoded. A bare A3144 is active
 * low, but breakout boards that add a comparator or LED driver stage invert it,
 * so the same code has to work either way. Whatever the pin reads while no
 * magnet is present is taken as the idle level; the opposite level is a magnet.
 *
 * KEEP MAGNETS AWAY during the first second after reset, or the sense inverts.
 */

static const int PIN_HALL = 27;

static const int      CONFIRM_SAMPLES = 5;
static const uint32_t REPORT_INTERVAL_MS = 300;

static int g_idleLevel = HIGH;  // learned in setup()

static bool magnetPresent() {
  for (int i = 0; i < CONFIRM_SAMPLES; i++) {
    if (digitalRead(PIN_HALL) == g_idleLevel) return false;
    delay(2);
  }
  return true;
}

// Sample the resting state and adopt it as "no magnet".
static void learnIdleLevel() {
  Serial.println("Calibrating - keep MAGNETS AWAY for 1 second...");
  int high = 0, low = 0;
  for (int i = 0; i < 100; i++) {
    if (digitalRead(PIN_HALL) == HIGH) high++; else low++;
    delay(10);
  }
  g_idleLevel = (high >= low) ? HIGH : LOW;

  Serial.printf("Idle level = %s  (%d high / %d low samples)\n",
                g_idleLevel == HIGH ? "HIGH" : "LOW", high, low);
  Serial.printf("So: magnet = %s on GPIO%d\n",
                g_idleLevel == HIGH ? "LOW" : "HIGH", PIN_HALL);

  // A clean idle read is all-or-nothing. A mix means the line is floating or
  // noisy, and the detection below will be unreliable.
  int minority = (high < low) ? high : low;
  if (minority > 5) {
    Serial.println("WARNING: line is unstable while idle - check the GPIO27 jumper.");
  }
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println();
  Serial.println("=== A3144 magnet detector ===");

  pinMode(PIN_HALL, INPUT_PULLUP);
  delay(20);

  learnIdleLevel();
  Serial.println();
  Serial.println("Bring a magnet near the sensor.");
  Serial.println("Unipolar part: if nothing happens, FLIP THE MAGNET OVER.");
  Serial.println();
}

void loop() {
  static bool wasPresent = false;
  bool present = magnetPresent();

  if (present != wasPresent) {
    Serial.println(present ? ">>> magnet arrived" : "<<< magnet removed");
    wasPresent = present;
  }

  Serial.println(present ? "MAGNET DETECTED" : "no magnet");
  delay(REPORT_INTERVAL_MS);
}

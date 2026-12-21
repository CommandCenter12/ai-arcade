// =====================================================================================
//  AI Arcade controls: turns 2 joysticks + 7 buttons into a Bluetooth keyboard.
//  Board: plain ESP32 ("ESP32 Dev Module" / WROOM-32 / DevKit V1). Wiring: see WIRING.md.
//
//  It sends the same keys as a real keyboard, so the arcade, the menu and every game work:
//    Joystick 1 = arrow keys     P1 A = Space   P1 B = Enter
//    Joystick 2 = W A S D        P2 A = F       P2 B = G
//    Start = Enter   Menu = Esc   Save = T      (pressing a stick down works like its A button)
//
//  Uses only the BLE library that comes with the ESP32 boards package. Nothing extra to install.
//
//  TEST MODE: open Tools > Serial Monitor at 115200 baud. Every button you press is printed,
//  so you can check your wiring. Set SHOW_JOYSTICK_NUMBERS to 1 to also see the stick values.
// =====================================================================================

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEHIDDevice.h>
#include <BLESecurity.h>

// ---------------- Settings you can change ----------------
const char* NAME = "AI Arcade Controls";   // the name you see when pairing
#define SHOW_JOYSTICK_NUMBERS 0            // 1 = print the joystick numbers 3 times a second

// If a joystick moves the wrong way, flip these (true / false) and upload again
const bool J1_SWAP_XY = false, J1_FLIP_X = false, J1_FLIP_Y = false;
const bool J2_SWAP_XY = false, J2_FLIP_X = false, J2_FLIP_Y = false;

const int PUSH = 1200;      // how far (out of about 2000) a stick must move before it counts
const int LET_GO = 900;     // a bit less, so a stick right on the edge doesn't flicker

// ---------------- Pins (same as WIRING.md) ----------------
const int J1_X = 34, J1_Y = 35, J1_SW = 25;
const int J2_X = 32, J2_Y = 33, J2_SW = 26;
const int LED = 2;          // the small blue light on most ESP32 boards

// ---------------- Keyboard key numbers (from the USB keyboard standard) ----------------
const uint8_t KEY_A = 0x04, KEY_D = 0x07, KEY_F = 0x09, KEY_G = 0x0A, KEY_S = 0x16, KEY_T = 0x17, KEY_W = 0x1A;
const uint8_t KEY_ENTER = 0x28, KEY_ESC = 0x29, KEY_SPACE = 0x2C;
const uint8_t KEY_RIGHT = 0x4F, KEY_LEFT = 0x50, KEY_DOWN = 0x51, KEY_UP = 0x52;

struct Button { const char* name; int pin; uint8_t key; bool down; bool lastRaw; unsigned long changedAt; };
Button buttons[] = {
  { "P1 A (Space)",      16,    KEY_SPACE },
  { "P1 B (Enter)",      17,    KEY_ENTER },
  { "P2 A (F)",          18,    KEY_F },
  { "P2 B (G)",          19,    KEY_G },
  { "Start (Enter)",     21,    KEY_ENTER },
  { "Menu (Esc)",        22,    KEY_ESC },
  { "Save (T)",          23,    KEY_T },
  { "Stick 1 press (Space)", J1_SW, KEY_SPACE },
  { "Stick 2 press (F)",     J2_SW, KEY_F },
};
const int BUTTON_COUNT = sizeof(buttons) / sizeof(buttons[0]);

struct Stick {
  const char* name; int pinX, pinY; bool swapXY, flipX, flipY;
  uint8_t up, down, left, right;
  int centerX, centerY; bool isUp, isDown, isLeft, isRight;
};
Stick sticks[] = {
  { "Joystick 1", J1_X, J1_Y, J1_SWAP_XY, J1_FLIP_X, J1_FLIP_Y, KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT },
  { "Joystick 2", J2_X, J2_Y, J2_SWAP_XY, J2_FLIP_X, J2_FLIP_Y, KEY_W,  KEY_S,    KEY_A,    KEY_D },
};

// ---------------- Bluetooth keyboard ----------------
// This "report map" tells the computer: I am a normal keyboard (up to 6 keys at once).
const uint8_t REPORT_MAP[] = {
  0x05, 0x01, 0x09, 0x06, 0xA1, 0x01, 0x85, 0x01,             // keyboard, report number 1
  0x05, 0x07, 0x19, 0xE0, 0x29, 0xE7, 0x15, 0x00, 0x25, 0x01,
  0x75, 0x01, 0x95, 0x08, 0x81, 0x02,                         // 8 bits: Shift, Ctrl... (we send none)
  0x95, 0x01, 0x75, 0x08, 0x81, 0x01,                         // 1 empty byte
  0x95, 0x06, 0x75, 0x08, 0x15, 0x00, 0x25, 0x65,
  0x05, 0x07, 0x19, 0x00, 0x29, 0x65, 0x81, 0x00,             // 6 keys held at the same time
  0xC0
};

BLEHIDDevice* hid;
BLECharacteristic* keyboard;
bool connected = false;

class Connection : public BLEServerCallbacks {
  void onConnect(BLEServer* server) {
    connected = true;
    Serial.println("Connected to the computer!");
  }
  void onDisconnect(BLEServer* server) {
    connected = false;
    Serial.println("Disconnected. Waiting for the computer to connect again...");
    BLEDevice::startAdvertising();   // let the computer find us again
  }
};

void startBluetooth() {
  BLEDevice::init(NAME);
  BLEServer* server = BLEDevice::createServer();
  server->setCallbacks(new Connection());

  hid = new BLEHIDDevice(server);
  keyboard = hid->inputReport(1);
  hid->manufacturer("AI Arcade");
  hid->pnp(0x02, 0xe502, 0xa111, 0x0210);
  hid->hidInfo(0x00, 0x01);

  BLESecurity* security = new BLESecurity();
  security->setAuthenticationMode(ESP_LE_AUTH_BOND);   // remember the computer after pairing

  hid->reportMap((uint8_t*)REPORT_MAP, sizeof(REPORT_MAP));
  hid->startServices();

  BLEAdvertising* advertising = server->getAdvertising();
  advertising->setAppearance(0x03C1);                    // shows a keyboard icon when pairing
  advertising->addServiceUUID(hid->hidService()->getUUID());
  advertising->start();
  hid->setBatteryLevel(100);
}

// ---------------- Reading the controls ----------------
int averageRead(int pin) {
  long total = 0;
  for (int i = 0; i < 16; i++) total += analogRead(pin);
  return total / 16;
}

// Remembers where each stick rests. Don't touch the sticks while the ESP32 starts!
void findCenters() {
  for (Stick& s : sticks) {
    s.centerX = averageRead(s.pinX);
    s.centerY = averageRead(s.pinY);
    Serial.printf("%s centre: x=%d y=%d\n", s.name, s.centerX, s.centerY);
  }
}

// true while one direction of a stick is pushed (with a little "sticky" zone so it doesn't flicker)
bool pushed(bool wasOn, int amount) {
  return wasOn ? amount > LET_GO : amount > PUSH;
}

void readStick(Stick& s) {
  int x = averageRead(s.pinX) - s.centerX;
  int y = averageRead(s.pinY) - s.centerY;
  if (s.swapXY) { int t = x; x = y; y = t; }
  if (s.flipX) x = -x;
  if (s.flipY) y = -y;
  s.isLeft = pushed(s.isLeft, -x);
  s.isRight = pushed(s.isRight, x);
  s.isUp = pushed(s.isUp, -y);
  s.isDown = pushed(s.isDown, y);
#if SHOW_JOYSTICK_NUMBERS
  static unsigned long lastPrint[2];
  int i = &s - sticks;
  if (millis() - lastPrint[i] > 330) {
    lastPrint[i] = millis();
    Serial.printf("%s  x=%5d  y=%5d\n", s.name, x, y);
  }
#endif
}

void readButton(Button& b) {
  bool raw = digitalRead(b.pin) == LOW;   // pressed = connected to GND = LOW
  if (raw != b.lastRaw) { b.lastRaw = raw; b.changedAt = millis(); }
  if (raw != b.down && millis() - b.changedAt > 15) {   // ignore the tiny "bounce" of a real button
    b.down = raw;
    Serial.printf("%s %s\n", b.name, raw ? "pressed" : "released");
  }
}

// ---------------- Sending keys ----------------
uint8_t lastSent[6];

void addKey(uint8_t* keys, int& count, uint8_t key) {
  for (int i = 0; i < count; i++) if (keys[i] == key) return;   // already in the list
  if (count < 6) keys[count++] = key;
}

void sendKeys() {
  uint8_t keys[6] = { 0 };
  int count = 0;
  for (Stick& s : sticks) {
    if (s.isUp) addKey(keys, count, s.up);
    if (s.isDown) addKey(keys, count, s.down);
    if (s.isLeft) addKey(keys, count, s.left);
    if (s.isRight) addKey(keys, count, s.right);
  }
  for (Button& b : buttons) if (b.down) addKey(keys, count, b.key);

  if (memcmp(keys, lastSent, 6) == 0) return;   // nothing changed
  memcpy(lastSent, keys, 6);

  // Test mode: print stick changes too
  for (Stick& s : sticks) {
    static bool shown[2][4];
    int i = &s - sticks;
    bool now[4] = { s.isUp, s.isDown, s.isLeft, s.isRight };
    const char* names[4] = { "up", "down", "left", "right" };
    for (int d = 0; d < 4; d++) {
      if (now[d] != shown[i][d]) Serial.printf("%s %s %s\n", s.name, names[d], now[d] ? "pushed" : "let go");
      shown[i][d] = now[d];
    }
  }

  if (!connected) return;
  uint8_t report[8] = { 0, 0, keys[0], keys[1], keys[2], keys[3], keys[4], keys[5] };
  keyboard->setValue(report, sizeof(report));
  keyboard->notify();
}

// ---------------- Start + main loop ----------------
void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\nAI Arcade controls starting. Don't touch the joysticks for a second...");
  pinMode(LED, OUTPUT);
  for (Button& b : buttons) pinMode(b.pin, INPUT_PULLUP);
  analogReadResolution(12);   // numbers from 0 to 4095
  delay(500);
  findCenters();
  startBluetooth();
  Serial.printf("Ready. On the computer, open Bluetooth settings and connect to \"%s\".\n", NAME);
  Serial.println("Press buttons and move the sticks: each one is printed here (test mode).");
}

void loop() {
  for (Stick& s : sticks) readStick(s);
  for (Button& b : buttons) readButton(b);
  sendKeys();
  // Light: on = connected, slow blink = waiting to connect
  digitalWrite(LED, connected ? HIGH : (millis() / 500) % 2);
  delay(5);
}

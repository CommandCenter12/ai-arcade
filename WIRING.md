# Wiring the arcade

## The big picture

```
  wall socket
      │
  ┌───┴──────────────────┐
  │ Pi power supply      │  Pi 5: official 27 W USB-C.  Pi 4: official 15 W USB-C
  └───┬──────────────────┘
      │ USB-C
  ┌───▼───────────────┐  micro-HDMI port 0 ───────────► screen (HDMI in). Screen has its own power plug
  │                   │
  │   Raspberry Pi    │  USB-A ───────────────────────► ESP32 (power, and keys if you use USB mode)
  │                   │
  │                   │  USB-A / HDMI sound ──────────► speakers (Pi 5 has no headphone jack)
  │                   │
  │                   │  Bluetooth (no wires) ────────► Xbox / PS5 controllers, and the ESP32 in Bluetooth mode
  └───────────────────┘
             ▲
             │  Wi-Fi or network cable: needed for the AI and for online play
```

**Why the joysticks don't go straight into the Pi:** those joysticks are *analog*. They give an in-between
voltage (how far you push), and the Pi can only read on/off. The ESP32 can read in-between voltages, so all
the controls go into the ESP32 and it acts like a keyboard for the Pi.

## ESP32 (plain ESP32 / WROOM-32 / "DevKit V1")

### Joysticks (the 5-pin boards)
| Joystick pin | Player 1 joystick → ESP32 | Player 2 joystick → ESP32 |
|---|---|---|
| GND | GND | GND |
| +5V / VCC | **3V3** (not 5V! 5V can damage the ESP32 pins) | **3V3** |
| VRx | GPIO 34 | GPIO 32 |
| VRy | GPIO 35 | GPIO 33 |
| SW (press the stick, works like A) | GPIO 25 | GPIO 26 |

### Buttons (arcade buttons, 2 wires each)
One wire to the GPIO pin, the other wire to **GND**. All the GND wires can be joined in a chain ("ground bus").

| Button | ESP32 pin | Sends key |
|---|---|---|
| Player 1 A | GPIO 16 | Space |
| Player 1 B | GPIO 17 | Enter |
| Player 2 A | GPIO 18 | F |
| Player 2 B | GPIO 19 | G |
| Start | GPIO 21 | Enter |
| Menu (back) | GPIO 22 | Esc |
| Save to Top Games | GPIO 23 | T |

Joystick 1 sends the arrow keys and joystick 2 sends W A S D, the same keys as the keyboard, so every game works.

**Why these pins:** GPIO 32–39 can read joysticks *while Bluetooth is on* (the other "analog" pins can't).
GPIO 34 and 35 are input-only, which is fine for joysticks. Stay away from GPIO 0, 2, 12 and 15 (they affect
starting up) and 6–11 (used by the memory chip).

If you have an **ESP32-S3** instead: use GPIO 4, 5, 6, 7 for the joysticks and 8–18 for the buttons.
It can also act as a USB keyboard.

### Powering the ESP32
- **Inside the cabinet (best):** USB cable from the Pi to the ESP32. Nothing to charge.
- **Battery (separate wireless controller):** 7.4 V battery → small 5 V buck converter → ESP32 `5V`/`VIN` and `GND`.
  Never connect the battery to `3V3`. A 7.4 V pack needs a 2S (8.4 V) charger, not a phone charger.
  Easier: a small USB power bank into the ESP32's USB port.

The ESP32 program (Bluetooth keyboard) is the next step. It will include a test mode that shows which key each
button sends.

## Xbox / PS5 controllers
- **Mac:** System Settings → Bluetooth. Xbox: hold the small pair button on top until the logo flashes fast.
  PS5: hold **PS + Create** until the light bar flashes.
- **Raspberry Pi:** the Bluetooth icon at the top right → Add device, same buttons as above.
- Then **press any button once** on the arcade page. Browsers only notice a controller after a button press.
- First controller = player 1, second = player 2.

| Controller | Does |
|---|---|
| Stick or d-pad | move |
| A / Cross, X / Square | A (Space) |
| B / Circle | B (Enter) |
| Y / Triangle | save to Top Games (T) |
| View / Create | back to menu (Esc) |
| Menu / Options | Enter |

## Raspberry Pi setup (short version)
1. Install Raspberry Pi OS (64-bit, with desktop) with Raspberry Pi Imager. Set up Wi-Fi in the Imager.
2. Copy this folder to the Pi, for example `git clone` it into `/home/pi/ai-arcade`, and put your key in `api_key.txt`.
3. Optional, for online play: install cloudflared:
   `curl -L -o cloudflared.deb https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64.deb && sudo dpkg -i cloudflared.deb`
4. Start on boot: add this line to `~/.config/labwc/autostart`:
   `/home/pi/ai-arcade/start.sh`

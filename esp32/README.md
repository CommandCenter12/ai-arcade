# ESP32 controls (Bluetooth keyboard)

`arcade_controls/arcade_controls.ino` turns 2 joysticks + 7 buttons into a Bluetooth keyboard.
Wire it first: see `../WIRING.md`.

## Put the program on the ESP32 (once)
1. Install **Arduino IDE 2** from arduino.cc.
2. Arduino IDE → **Tools → Board → Boards Manager**, search **esp32**, install **"esp32 by Espressif Systems"**.
3. Open `arcade_controls/arcade_controls.ino` (File → Open).
4. Plug the ESP32 into the Mac with a USB **data** cable (some cables only charge).
5. **Tools → Board → esp32 → ESP32 Dev Module**, and **Tools → Port** → the one that appears when you plug it in
   (on a Mac it looks like `/dev/cu.usbserial-...` or `/dev/cu.SLAB_USBtoUART`).
   No port? Your board needs a driver: search the chip name printed near its USB socket (CP2102 or CH340) + "Mac driver".
6. Click **Upload** (the → arrow). If it stops at "Connecting....", hold the **BOOT** button on the ESP32 until it starts.

## Test mode
**Tools → Serial Monitor**, set it to **115200 baud**, then press the ESP32's **EN / RST** button.
Every button and stick move is printed, like `P1 A (Space) pressed` or `Joystick 1 left pushed`.
Nothing printed for a button? Check its 2 wires (one to its pin, one to GND).

- A stick goes the wrong way? Change `J1_FLIP_X` / `J1_FLIP_Y` / `J1_SWAP_XY` (or `J2_...`) at the top and upload again.
- A stick moves on its own, or needs pushing too far? Change `PUSH` (smaller = more sensitive).
- Want to see the raw stick numbers? Set `SHOW_JOYSTICK_NUMBERS` to `1`.
- **Don't touch the sticks while the ESP32 starts.** It remembers where they rest.

## Connect it
On the Mac or Pi, open **Bluetooth settings** and connect to **"AI Arcade Controls"**.
The blue light on the ESP32 blinks while waiting and stays on when connected.
Test it in any text box first: joystick 1 moves the cursor, P2 A types `f`.

If it was paired before and stops connecting: remove "AI Arcade Controls" in Bluetooth settings and connect again.

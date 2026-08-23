export function Name() { return "Madlions MAD 60HE"; }
export function VendorId() { return 0x373B; }
export function ProductId() { return 0x105D; }
export function Publisher() { return "WhirlwindFX & Mariano"; }
export function Documentation(){ return "troubleshooting/madlions"; }
export function Size() { return [15, 5]; }
export function Type() { return "Hid"; }
export function DeviceType(){ return "keyboard"; }
export function Validate(endpoint) { return endpoint.interface === 1 && endpoint.usage === 0x0061 && endpoint.usage_page === 0xFF60 && endpoint.collection === 0x0000; }
export function ImageUrl() { return "https://assets.signalrgb.com/devices/brands/madlions/keyboards/mad-68he.png"; }

export function ControllableParameters(){
    return [
        {property:"shutdownColor", group:"lighting", label:"Shutdown Color", type:"color", default:"#000000"},
        {property:"LightingMode", group:"lighting", label:"Lighting Mode", type:"combobox", values:["Canvas", "Forced"], default:"Canvas"},
        {property:"forcedColor", group:"lighting", label:"Forced Color", type:"color", default:"#009bde"},
    ];
}

// 61 LED names — 5 rows
const vLedNames = [
    // Row 0 — 14 keys
    "Esc", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "=", "Backspace",
    // Row 1 — 14 keys
    "Tab", "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]", "\\",
    // Row 2 — 13 keys
    "Caps Lock", "A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "'", "Enter",
    // Row 3 — 12 keys
    "Left Shift", "Z", "X", "C", "V", "B", "N", "M", ",", ".", "/", "Right Shift",
    // Row 4 — 8 keys
    "Left Ctrl", "Left Win", "Left Alt", "Space", "Right Alt", "Fn", "Menu", "Right Ctrl"
];

// Matrix mapping:
// Row 0: Esc..= (cols 0-12), Backspace (col 13)
// Row 1: Tab..] (cols 0-12), \ (col 13)
// Row 2: Caps..' (cols 0-11), Enter (col 13)
// Row 3: LShift (col 0), Z-/ (cols 2-11), RShift (col 13)
// Row 4: LCtrl (0), LWin (1), LAlt (2), Space (6), RAlt (10), Menu (11), RCtrl (12), Fn (13)

const vLedPositions = [
    // Row 0 — cols 0-13
    [0,0],[1,0],[2,0],[3,0],[4,0],[5,0],[6,0],[7,0],[8,0],[9,0],[10,0],[11,0],[12,0],[13,0],
    // Row 1 — cols 0-13
    [0,1],[1,1],[2,1],[3,1],[4,1],[5,1],[6,1],[7,1],[8,1],[9,1],[10,1],[11,1],[12,1],[13,1],
    // Row 2 — cols 0-11, Enter at col 13
    [0,2],[1,2],[2,2],[3,2],[4,2],[5,2],[6,2],[7,2],[8,2],[9,2],[10,2],[11,2],[13,2],
    // Row 3 — LShift at 0, Z-/ at cols 2-11, RShift at col 13
    [0,3],[2,3],[3,3],[4,3],[5,3],[6,3],[7,3],[8,3],[9,3],[10,3],[11,3],[13,3],
    // Row 4 — LCtrl(0), LWin(1), LAlt(2), Space(6), RAlt(10), Fn(13), Menu(11), RCtrl(12)
    [0,4],[1,4],[2,4],[6,4],[10,4],[13,4],[11,4],[12,4]
];

export function LedNames() { return vLedNames; }
export function LedPositions() { return vLedPositions; }

export function Render() {
    sendColors();
}

export function Shutdown() {
    sendColors(shutdownColor);
}

let lastFrameBuffer = new Uint8Array(183);
let lastRenderTime = 0;
const MIN_FRAME_INTERVAL = 42; // ~24 FPS sweet spot: smooth motion with zero MCU packet collisions

function sendColors(overrideColor) {
    const now = Date.now();
    if (!overrideColor && now - lastRenderTime < MIN_FRAME_INTERVAL) {
        return;
    }

    const currentFrame = new Uint8Array(vLedNames.length * 3);
    const grid = [];
    for (let r = 0; r < 5; r++) grid.push(new Array(15).fill(null));

    for (let i = 0; i < vLedNames.length; i++) {
        const col = vLedPositions[i][0];
        const row = vLedPositions[i][1];
        const color = overrideColor
            ? hexToRgb(overrideColor)
            : (LightingMode === "Forced"
                ? hexToRgb(forcedColor)
                : device.color(col, row));

        grid[row][col] = color;
        currentFrame[i * 3]     = color[0];
        currentFrame[i * 3 + 1] = color[1];
        currentFrame[i * 3 + 2] = color[2];
    }

    // Atomic frame dirty check
    if (!overrideColor) {
        let changed = false;
        for (let j = 0; j < currentFrame.length; j++) {
            if (Math.abs(currentFrame[j] - lastFrameBuffer[j]) > 1) {
                changed = true;
                break;
            }
        }
        if (!changed) return;
    }

    lastRenderTime = now;
    lastFrameBuffer.set(currentFrame);

    // Send 33-byte packets
    for (let row = 0; row < 5; row++) {
        for (let sub = 0; sub < 2; sub++) {
            const offset = sub * 8;
            const pkt = [0x00, 0x07, 0x42, row, offset, 0x08];
            for (let pos = 0; pos < 8; pos++) {
                const c = grid[row][offset + pos];
                pkt.push(c ? c[0] : 0, c ? c[1] : 0, c ? c[2] : 0);
            }
            while (pkt.length < 33) pkt.push(0x00);
            device.write(pkt, 33);
        }
    }

    // Commit packet: flush full 61-key frame buffer atomically to physical LEDs
    const commitPkt = [0x00, 0x07, 0x41, 0x01, 0x00, 0x3A, 0xFF, 0x00, 0x00, 0xD2];
    while (commitPkt.length < 33) commitPkt.push(0x00);
    device.write(commitPkt, 33);
}

function hexToRgb(hex) {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return [parseInt(result[1], 16), parseInt(result[2], 16), parseInt(result[3], 16)];
}
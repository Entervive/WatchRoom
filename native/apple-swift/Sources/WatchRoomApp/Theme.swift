import SwiftUI

enum CinemaTheme {
    static let canvas = Color(hex: 0x0B0D10)
    static let header = Color(hex: 0x0F1217)
    static let panel = Color(hex: 0x13161C)
    static let elevated = Color(hex: 0x191D25)
    static let border = Color(hex: 0x222731)
    static let subtleBorder = Color(hex: 0x1E232C)
    static let accent = Color(hex: 0xE11D48)
    static let accentHover = Color(hex: 0xBE123C)
    static let textPrimary = Color(hex: 0xF1F5F9)
    static let textMuted = Color(hex: 0x9BA3B0)
    static let textDim = Color(hex: 0x6B7280)
    static let amber = Color(hex: 0xFBBF24)
    static let emerald = Color(hex: 0x34D399)
    static let rose = Color(hex: 0xFB7185)
}

extension Color {
    init(hex: UInt32) {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        self.init(red: r, green: g, blue: b)
    }

    init(cssHex: String) {
        let cleaned = cssHex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var value: UInt64 = 0
        Scanner(string: cleaned).scanHexInt64(&value)
        if cleaned.count == 6 {
            self.init(hex: UInt32(value))
        } else {
            self = CinemaTheme.accent
        }
    }
}

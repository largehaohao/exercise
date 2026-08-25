import Foundation

enum PhoneFormatting {
    static func normalize(_ raw: String) -> String? {
        var phone = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        phone = phone.replacingOccurrences(of: " ", with: "")
        phone = phone.replacingOccurrences(of: "-", with: "")
        if phone.hasPrefix("+86") {
            phone = String(phone.dropFirst(3))
        } else if phone.hasPrefix("0086"), phone.count >= 14 {
            phone = String(phone.dropFirst(4))
        } else if phone.hasPrefix("86"), phone.count == 13 {
            phone = String(phone.dropFirst(2))
        }
        guard phone.range(of: #"^1[3-9]\d{9}$"#, options: .regularExpression) != nil else {
            return nil
        }
        return phone
    }
}

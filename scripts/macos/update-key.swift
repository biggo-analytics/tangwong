import CryptoKit
import Foundation

// Current Sparkle generate_keys -x format. Do not log the private key or pass it as an argument.
let file = URL(fileURLWithPath: CommandLine.arguments[2])
switch CommandLine.arguments[1] {
case "generate":
    let key = Curve25519.Signing.PrivateKey()
    try key.rawRepresentation.base64EncodedData().write(to: file, options: .withoutOverwriting)
    print(key.publicKey.rawRepresentation.base64EncodedString())
case "verify":
    guard let bytes = Data(base64Encoded: try String(contentsOf: file, encoding: .utf8)
        .trimmingCharacters(in: .whitespacesAndNewlines)), bytes.count == 32 else {
        print("Expected a Sparkle private key in 32-byte seed format")
        exit(1)
    }
    let key = try Curve25519.Signing.PrivateKey(rawRepresentation: bytes)
    guard key.publicKey.rawRepresentation.base64EncodedString() == ProcessInfo.processInfo.environment["SPARKLE_PUBLIC_KEY"] else {
        print("Sparkle signing key does not match the embedded public key")
        exit(1)
    }
default:
    exit(2)
}

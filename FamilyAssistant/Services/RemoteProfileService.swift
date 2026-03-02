import Foundation

struct RemoteProfileService {
    func upsertProfile(phone: String, preferredLanguage: String, baseURL: URL) async throws {
        let normalizedPhone = PhoneNumberSupport.normalize(phone)
        guard !normalizedPhone.isEmpty else { return }

        var request = URLRequest(url: baseURL.appending(path: "v1/profile/upsert"))
        request.httpMethod = "POST"
        request.timeoutInterval = 20
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(Payload(phone: normalizedPhone, preferredLanguage: preferredLanguage))

        let (_, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw NSError(domain: "RemoteProfileService", code: 1, userInfo: [NSLocalizedDescriptionKey: "Profile sync failed"])
        }
    }

    private struct Payload: Encodable {
        let phone: String
        let preferredLanguage: String
    }
}

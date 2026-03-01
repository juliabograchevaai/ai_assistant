import Foundation

struct RemoteRecordsService {
    func fetchRecords(phone: String, baseURL: URL) async throws -> [RemoteRecord] {
        guard !phone.isEmpty else { return [] }

        var components = URLComponents(url: baseURL.appending(path: "v1/records"), resolvingAgainstBaseURL: false)
        components?.queryItems = [
            URLQueryItem(name: "phone", value: phone),
            URLQueryItem(name: "limit", value: "200")
        ]

        guard let url = components?.url else {
            throw URLError(.badURL)
        }

        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.timeoutInterval = 30

        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            let body = String(data: data, encoding: .utf8) ?? "<empty>"
            throw NSError(domain: "RemoteRecordsService", code: 1, userInfo: [NSLocalizedDescriptionKey: body])
        }

        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let payload = try decoder.decode(RemoteRecordsResponse.self, from: data)
        return payload.records
    }
}

struct RemoteRecordsResponse: Decodable {
    let records: [RemoteRecord]
}

struct RemoteRecord: Decodable {
    struct InputPayload: Decodable {
        let prompt: String
        let text: String
        let childNames: [String]
    }

    struct Item: Decodable {
        let text: String
        let dueDateText: String?
        let child: String?
        let source: String
    }

    struct AnalysisPayload: Decodable {
        let targetLanguage: String
        let summary: [String]
        let actionItems: [Item]
        let deadlines: [Item]
        let bringBuyItems: [Item]
        let clarificationQuestions: [String]
    }

    let id: String
    let phone: String
    let sourceChannel: String
    let createdAt: Date
    let input: InputPayload
    let analysis: AnalysisPayload
}

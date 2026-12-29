import Foundation

struct ScannerType {
    static let TWAINSCANNER: Int = 0x10
    static let WIASCANNER: Int = 0x20
    static let TWAINX64SCANNER: Int = 0x40
    static let ICASCANNER: Int = 0x80
    static let SANESCANNER: Int = 0x100
    static let ESCLSCANNER: Int = 0x200
    static let WIFIDIRECTSCANNER: Int = 0x400
    static let WIATWAINSCANNER: Int = 0x800
}

struct DwtScanJobResponse: Decodable {
    let jobuid: String
    let status: String?
}

enum ScannerControllerError: LocalizedError {
    case invalidURL
    case invalidResponse
    case httpError(statusCode: Int, body: String)
    case missingJobUid

    var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "Invalid Dynamic Web TWAIN service URL."
        case .invalidResponse:
            return "Unexpected non-HTTP response from scanning service."
        case .httpError(let code, let body):
            return "HTTP \(code): \(body)"
        case .missingJobUid:
            return "POST /api/device/scanners/jobs did not return a jobuid."
        }
    }
}

final class ScannerController {
    private let httpClient: URLSession

    init(session: URLSession = .shared) {
        self.httpClient = session
    }

    private func applyAuth(_ request: inout URLRequest, accessToken: String?) {
        if let token = accessToken?.trimmingCharacters(in: .whitespacesAndNewlines), !token.isEmpty {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
    }

    private func normalizedHost(_ host: String) -> String {
        var trimmed = host.trimmingCharacters(in: .whitespacesAndNewlines)
        while trimmed.hasSuffix("/") { trimmed.removeLast() }
        return trimmed
    }

    func getDevices(host: String, scannerType: Int? = nil, accessToken: String? = nil) async throws -> [[String: Any]] {
        let base = normalizedHost(host)
        var urlString = "\(base)/api/device/scanners"
        if let scannerType = scannerType {
            urlString += "?type=\(scannerType)"
        }
        guard let url = URL(string: urlString) else { throw ScannerControllerError.invalidURL }

        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        applyAuth(&request, accessToken: accessToken)

        let (data, response) = try await httpClient.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else { throw ScannerControllerError.invalidResponse }
        guard httpResponse.statusCode == 200 else {
            throw ScannerControllerError.httpError(
                statusCode: httpResponse.statusCode,
                body: String(data: data, encoding: .utf8) ?? ""
            )
        }
        let parsed = try JSONSerialization.jsonObject(with: data)
        return (parsed as? [[String: Any]]) ?? []
    }

    func createScanJob(
        host: String,
        licenseKey: String,
        device: String,
        config: [String: Any],
        timeout: Int = 30,
        accessToken: String? = nil
    ) async throws -> String {
        let base = normalizedHost(host)
        guard let url = URL(string: "\(base)/api/device/scanners/jobs") else {
            throw ScannerControllerError.invalidURL
        }

        let payload: [String: Any] = [
            "autoRun": true,
            "device": device,
            "config": config,
            "scannerFailureTimeout": timeout,
        ]

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(licenseKey.trimmingCharacters(in: .whitespacesAndNewlines), forHTTPHeaderField: "DWT-PRODUCT-KEY")
        applyAuth(&request, accessToken: accessToken)
        request.httpBody = try JSONSerialization.data(withJSONObject: payload)

        let (data, response) = try await httpClient.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else { throw ScannerControllerError.invalidResponse }
        guard httpResponse.statusCode == 200 || httpResponse.statusCode == 201 else {
            throw ScannerControllerError.httpError(
                statusCode: httpResponse.statusCode,
                body: String(data: data, encoding: .utf8) ?? ""
            )
        }

        let job = try JSONDecoder().decode(DwtScanJobResponse.self, from: data)
        guard !job.jobuid.isEmpty else { throw ScannerControllerError.missingJobUid }
        return job.jobuid
    }

    func getImageStreams(
        host: String,
        jobUid: String,
        imageType: String = "image/jpeg",
        accessToken: String? = nil
    ) async throws -> [Data] {
        let base = normalizedHost(host)
        let encodedJob = jobUid.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? jobUid
        let encodedType = imageType.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? imageType
        guard let url = URL(string: "\(base)/api/device/scanners/jobs/\(encodedJob)/next-page?type=\(encodedType)") else {
            throw ScannerControllerError.invalidURL
        }

        var pages: [Data] = []
        while true {
            var request = URLRequest(url: url)
            request.httpMethod = "GET"
            applyAuth(&request, accessToken: accessToken)

            let (data, response) = try await httpClient.data(for: request)
            guard let httpResponse = response as? HTTPURLResponse else { throw ScannerControllerError.invalidResponse }

            if httpResponse.statusCode == 204 || httpResponse.statusCode == 404 || httpResponse.statusCode == 410 {
                break
            }
            guard httpResponse.statusCode == 200 else {
                throw ScannerControllerError.httpError(
                    statusCode: httpResponse.statusCode,
                    body: String(data: data, encoding: .utf8) ?? ""
                )
            }
            if data.isEmpty { break }
            pages.append(data)
        }
        return pages
    }

    func deleteJob(host: String, jobUid: String, accessToken: String? = nil) async {
        let base = normalizedHost(host)
        let encodedJob = jobUid.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? jobUid
        guard let url = URL(string: "\(base)/api/device/scanners/jobs/\(encodedJob)") else { return }

        var request = URLRequest(url: url)
        request.httpMethod = "DELETE"
        applyAuth(&request, accessToken: accessToken)
        _ = try? await httpClient.data(for: request)
    }
}

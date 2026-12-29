import Foundation
#if os(macOS)
import AppKit
typealias PlatformImage = NSImage
#else
import UIKit
typealias PlatformImage = UIImage
#endif

@MainActor
final class ScannerViewModel: ObservableObject {
    @Published var rawScanners: [[String: Any]] = []
    @Published var selectedScannerName: String?
    @Published var scannedImages: [PlatformImage] = []
    @Published var errorMessage: String?

    var apiURL = "http://192.168.1.20:18622"
    var licenseKey = "YOUR-LICENSE-KEY"
    var accessToken: String? = nil

    private let scannerController = ScannerController()
    private let scanConfig: [String: Any] = [
        "IfShowUI": false,
        "PixelType": 2,
        "Resolution": 200,
        "IfFeederEnabled": false,
        "IfDuplexEnabled": false,
    ]

    func fetchScanners() async {
        do {
            let devices = try await scannerController.getDevices(
                host: apiURL,
                scannerType: ScannerType.TWAINX64SCANNER | ScannerType.ESCLSCANNER | ScannerType.ICASCANNER,
                accessToken: accessToken
            )
            rawScanners = devices
            selectedScannerName = devices.first?["name"] as? String
            errorMessage = nil
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func scanDocument() async {
        guard
            let scanner = rawScanners.first(where: { $0["name"] as? String == selectedScannerName }),
            let device = scanner["device"] as? String
        else {
            errorMessage = "Select a scanner before starting a scan."
            return
        }

        var createdJobUid: String?
        do {
            let jobUid = try await scannerController.createScanJob(
                host: apiURL,
                licenseKey: licenseKey,
                device: device,
                config: scanConfig,
                accessToken: accessToken
            )
            createdJobUid = jobUid
            let pages = try await scannerController.getImageStreams(
                host: apiURL,
                jobUid: jobUid,
                imageType: "image/jpeg",
                accessToken: accessToken
            )
            for data in pages {
                #if os(macOS)
                if let image = NSImage(data: data) { scannedImages.append(image) }
                #else
                if let image = UIImage(data: data) { scannedImages.append(image) }
                #endif
            }
            errorMessage = nil
        } catch {
            errorMessage = error.localizedDescription
        }

        if let jobUid = createdJobUid {
            await scannerController.deleteJob(host: apiURL, jobUid: jobUid, accessToken: accessToken)
        }
    }
}

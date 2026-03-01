import Foundation

enum BackendConfig {
    static var baseURL: URL? {
#if targetEnvironment(simulator)
        return URL(string: "http://127.0.0.1:8787")
#else
        return URL(string: "http://192.168.1.20:8787")
#endif
    }
}

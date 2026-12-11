import Foundation

/// Helper for building JS payloads in the legacy response shape.
struct ResponseGenerator {

    private static let valueResponseKey = "value"
    private static let statusResponseKey = "status"

    /// Wraps a boolean value into the response shape.
    public static func fromBoolean(_ value: Bool) -> [String: Bool] {
        return value ? successResponse() : failResponse()
    }

    /// Returns a success response with value=true.
    public static func successResponse() -> [String: Bool] {
        return [valueResponseKey: true]
    }

    /// Returns a failure response with value=false.
    public static func failResponse() -> [String: Bool] {
        return [valueResponseKey: false]
    }

    /// Wraps arbitrary data into the response shape.
    public static func dataResponse(_ data: Any) -> [String: Any] {
        return [valueResponseKey: data]
    }

    /// Wraps the recording status into the response shape.
    public static func statusResponse(_ data: CurrentRecordingStatus) -> [String: String] {
        return [statusResponseKey: data.rawValue]
    }

}

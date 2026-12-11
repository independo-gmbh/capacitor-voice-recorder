import AVFoundation
import XCTest
@testable import VoiceRecorder

/// Fails every operation that would put a file in place of another; all other operations use the real file system.
private final class FailingPlacementFileManager: FileManager {
    struct PlacementError: Error {}

    override func moveItem(at srcURL: URL, to dstURL: URL) throws {
        throw PlacementError()
    }

    override func replaceItem(
        at originalItemURL: URL,
        withItemAt newItemURL: URL,
        backupItemName: String?,
        options: FileManager.ItemReplacementOptions = [],
        resultingItemURL resultingURL: AutoreleasingUnsafeMutablePointer<NSURL?>?
    ) throws {
        throw PlacementError()
    }
}

final class AudioSegmentMergerTests: XCTestCase {
    private let directory = AudioFixtures.uniqueTemporaryDirectoryURL()

    override func setUpWithError() throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: directory)
    }

    private func merge(_ segments: [URL], into output: URL, fileManager: FileManager = .default) -> Bool {
        let done = expectation(description: "merge completes")
        var result = false
        var calls = 0
        AudioSegmentMerger.merge(
            segments: segments,
            into: output,
            tempDirectory: directory,
            fileManager: fileManager
        ) { success in
            calls += 1
            result = success
            done.fulfill()
        }
        wait(for: [done], timeout: AudioFixtures.mergeTimeout)
        XCTAssertEqual(calls, 1)
        return result
    }

    func testMergesTwoSegmentsIntoPlayableM4a() throws {
        let first = try AudioFixtures.writeToneSegment(seconds: 1.0, in: directory)
        let second = try AudioFixtures.writeToneSegment(seconds: 0.5, in: directory)
        let output = directory.appendingPathComponent("merged.m4a")

        XCTAssertTrue(merge([first, second], into: output))

        XCTAssertTrue(FileManager.default.fileExists(atPath: output.path))
        XCTAssertEqual(try AudioFixtures.durationSeconds(of: output), 1.5, accuracy: 0.1)
        XCTAssertTrue(FileManager.default.fileExists(atPath: first.path), "inputs stay untouched")
        XCTAssertTrue(FileManager.default.fileExists(atPath: second.path), "inputs stay untouched")
    }

    func testOutputCanReplaceTheFirstSegment() throws {
        // CustomMediaRecorder merges into the path of the first segment.
        let first = try AudioFixtures.writeToneSegment(seconds: 1.0, in: directory)
        let second = try AudioFixtures.writeToneSegment(seconds: 0.5, in: directory)

        XCTAssertTrue(merge([first, second], into: first))

        XCTAssertEqual(try AudioFixtures.durationSeconds(of: first), 1.5, accuracy: 0.1)
    }

    func testFirstSegmentSurvivesWhenTheMergedFileCannotBePutInPlace() throws {
        let first = try AudioFixtures.writeToneSegment(seconds: 1.0, in: directory)
        let second = try AudioFixtures.writeToneSegment(seconds: 0.5, in: directory)

        XCTAssertFalse(merge([first, second], into: first, fileManager: FailingPlacementFileManager()))

        XCTAssertEqual(try AudioFixtures.durationSeconds(of: first), 1.0, accuracy: 0.1, "first segment is intact")
        let leftovers = try FileManager.default.contentsOfDirectory(atPath: directory.path)
            .filter { $0.hasPrefix("temp-merged-") }
        XCTAssertEqual(leftovers, [], "temporary export is removed")
    }

    func testFailsForUnreadableSegment() throws {
        let first = try AudioFixtures.writeToneSegment(seconds: 0.5, in: directory)
        let broken = directory.appendingPathComponent("broken.m4a")
        try Data("not audio".utf8).write(to: broken)
        let output = directory.appendingPathComponent("merged.m4a")

        XCTAssertFalse(merge([first, broken], into: output))

        XCTAssertFalse(FileManager.default.fileExists(atPath: output.path))
    }

    func testSingleSegmentStillProducesM4a() throws {
        let only = try AudioFixtures.writeToneSegment(seconds: 0.5, in: directory)
        let output = directory.appendingPathComponent("merged.m4a")

        XCTAssertTrue(merge([only], into: output))

        XCTAssertEqual(try AudioFixtures.durationSeconds(of: output), 0.5, accuracy: 0.1)
    }
}

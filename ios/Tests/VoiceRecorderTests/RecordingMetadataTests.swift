import AVFoundation
import XCTest
@testable import VoiceRecorder

final class RecordingMetadataTests: XCTestCase {
    func testAverageBitrateCoversTheWholeFile() {
        XCTAssertEqual(RecordingMetadata.averageBitrate(sizeBytes: 8000, msDuration: 1000), 64000)
        XCTAssertEqual(RecordingMetadata.averageBitrate(sizeBytes: 1, msDuration: 3), 2667)
    }

    func testAverageBitrateIsUnknownWithoutAPositiveDuration() {
        XCTAssertNil(RecordingMetadata.averageBitrate(sizeBytes: 8000, msDuration: 0))
        XCTAssertNil(RecordingMetadata.averageBitrate(sizeBytes: 8000, msDuration: -1))
    }

    func testNamesAacLowComplexity() {
        let info = AudioFileInfo(formatID: kAudioFormatMPEG4AAC, sampleRate: 44100, channels: 1)

        let metadata = RecordingMetadata.make(info: info, sizeBytes: 8000, msDuration: 1000)

        XCTAssertEqual(metadata.codecs, "mp4a.40.2")
        XCTAssertEqual(metadata.sampleRate, 44100)
        XCTAssertEqual(metadata.channels, 1)
        XCTAssertEqual(metadata.averageBitrate, 64000)
        XCTAssertEqual(metadata.sizeBytes, 8000)
    }

    func testAverageBitrateExcludesTheContainerWhenTheAudioDataIsKnown() {
        // 8000 bytes of audio in a 64000-byte file: the padding must not count.
        let info = AudioFileInfo(formatID: kAudioFormatMPEG4AAC, sampleRate: 44100, channels: 1,
                                 audioDataBytes: 8000, audioDataSeconds: 1.0)

        let metadata = RecordingMetadata.make(info: info, sizeBytes: 64000, msDuration: 1000)

        XCTAssertEqual(metadata.averageBitrate, 64000)
        XCTAssertEqual(metadata.sizeBytes, 64000)
    }

    func testAudioBitrateRounds() {
        let info = AudioFileInfo(formatID: kAudioFormatMPEG4AAC, sampleRate: 44100, channels: 1,
                                 audioDataBytes: 1, audioDataSeconds: 3.0)

        XCTAssertEqual(RecordingMetadata.audioBitrate(of: info), 3)
    }

    func testFallsBackToTheWholeFileWithoutAPositiveAudioDuration() {
        for seconds in [0.0, -1.0, Double.nan, Double.infinity] {
            let info = AudioFileInfo(formatID: kAudioFormatMPEG4AAC, sampleRate: 44100, channels: 1,
                                     audioDataBytes: 8000, audioDataSeconds: seconds)

            XCTAssertNil(RecordingMetadata.audioBitrate(of: info))
            XCTAssertEqual(RecordingMetadata.make(info: info, sizeBytes: 16000, msDuration: 1000).averageBitrate, 128000)
        }
    }

    func testFallsBackToTheWholeFileWithoutTheAudioDataSize() {
        let info = AudioFileInfo(formatID: kAudioFormatMPEG4AAC, sampleRate: 44100, channels: 1,
                                 audioDataBytes: nil, audioDataSeconds: 1.0)

        XCTAssertEqual(RecordingMetadata.make(info: info, sizeBytes: 16000, msDuration: 1000).averageBitrate, 128000)
    }

    func testNamesHeAac() {
        let info = AudioFileInfo(formatID: kAudioFormatMPEG4AAC_HE, sampleRate: 44100, channels: 1)

        XCTAssertEqual(RecordingMetadata.make(info: info, sizeBytes: 1, msDuration: 1).codecs, "mp4a.40.5")
    }

    func testLeavesOtherCodecsUnknown() {
        let info = AudioFileInfo(formatID: kAudioFormatLinearPCM, sampleRate: 44100, channels: 1)

        XCTAssertNil(RecordingMetadata.make(info: info, sizeBytes: 1, msDuration: 1).codecs)
    }

    func testReportsOnlyTheSizeWhenTheFileCouldNotBeRead() {
        let metadata = RecordingMetadata.make(info: nil, sizeBytes: 100, msDuration: 0)

        XCTAssertNil(metadata.codecs)
        XCTAssertNil(metadata.sampleRate)
        XCTAssertNil(metadata.channels)
        XCTAssertNil(metadata.averageBitrate)
        XCTAssertEqual(metadata.sizeBytes, 100)
    }
}

package app.independo.capacitorvoicerecorder.core;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class RecordingMetadataTest {

    private static final OutputSpec M4A = OutputSpec.forFormat(RecordingFormat.M4A);

    @Test
    public void averageBitrateCoversTheWholeFile() {
        assertEquals(Long.valueOf(64000L), RecordingMetadata.averageBitrate(8000, 1000));
        assertEquals(Long.valueOf(2667L), RecordingMetadata.averageBitrate(1, 3));
    }

    @Test
    public void averageBitrateIsUnknownWithoutAPositiveDuration() {
        assertNull(RecordingMetadata.averageBitrate(8000, 0));
        assertNull(RecordingMetadata.averageBitrate(8000, -1));
    }

    @Test
    public void readsTheTrackAndNamesTheAacProfile() {
        AudioTrackInfo info = new AudioTrackInfo("audio/mp4a-latm", 44100, 1, 2);

        RecordingMetadata metadata = RecordingMetadata.from(info, 8000, 1000, M4A);

        assertEquals("mp4a.40.2", metadata.codecs());
        assertEquals(Integer.valueOf(44100), metadata.sampleRate());
        assertEquals(Integer.valueOf(1), metadata.channels());
        assertEquals(Long.valueOf(64000L), metadata.averageBitrate());
        assertEquals(8000L, metadata.sizeBytes());
    }

    @Test
    public void namesHeAacByItsProfile() {
        AudioTrackInfo info = new AudioTrackInfo("audio/mp4a-latm", 44100, 1, 5);

        assertEquals("mp4a.40.5", RecordingMetadata.from(info, 8000, 1000, M4A).codecs());
    }

    @Test
    public void treatsAnAacTrackWithoutProfileAsLowComplexityWhenRecordedWithTheAacEncoder() {
        AudioTrackInfo info = new AudioTrackInfo("audio/mp4a-latm", 48000, 1, null);

        assertEquals("mp4a.40.2", RecordingMetadata.from(info, 8000, 1000, OutputSpec.forFormat(null)).codecs());
    }

    @Test
    public void leavesTheCodecsUnknownForANonAacTrack() {
        AudioTrackInfo info = new AudioTrackInfo("audio/opus", 48000, 1, null);

        assertNull(RecordingMetadata.from(info, 8000, 1000, M4A).codecs());
    }

    @Test
    public void reportsOnlyTheSizeWhenTheTrackCouldNotBeRead() {
        RecordingMetadata metadata = RecordingMetadata.from(null, 100, 0, M4A);

        assertNull(metadata.codecs());
        assertNull(metadata.sampleRate());
        assertNull(metadata.channels());
        assertNull(metadata.averageBitrate());
        assertEquals(100L, metadata.sizeBytes());
    }
}

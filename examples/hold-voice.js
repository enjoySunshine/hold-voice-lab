const loadSource = require('../tests/helpers/load-source.cjs');

const MP4Remuxer = loadSource()('remux/mp4-remuxer.js').default;
const ref = 1024 / 44100 * 1000;

function sample(dts, mark) {
    const unit = new Uint8Array([0x21, 0x00, 0x49, 0x90, 0x02, 0x19, 0x00, 0x23, 0x80]);
    unit[0] = mark;
    return { dts, pts: dts, cts: 0, unit, length: unit.byteLength };
}

function track(samples) {
    return {
        type: 'audio',
        id: 2,
        sequenceNumber: 0,
        samples,
        length: samples.reduce((sum, item) => sum + item.length, 0)
    };
}

function marksOf(segment) {
    const bytes = new Uint8Array(segment.data);
    const text = Buffer.from(bytes).toString('latin1');
    const at = text.indexOf('mdat');
    const size = (bytes[at - 4] * 16777216) + (bytes[at - 3] * 65536) + (bytes[at - 2] * 256) + bytes[at - 1];
    const payload = bytes.subarray(at + 4, at - 4 + size);
    const marks = [];
    for (let offset = 0; offset + 9 <= payload.length; offset += 9) {
        marks.push(payload[offset]);
    }
    return marks;
}

function feed(batches) {
    const remuxer = new MP4Remuxer({ fixAudioTimestampGap: true });
    const segments = [];
    remuxer._onInitSegment = () => {};
    remuxer._onMediaSegment = (type, segment) => {
        segments.push(segment);
    };
    remuxer._onTrackMetadataReceived('audio', {
        type: 'audio',
        codec: 'mp4a.40.2',
        originalCodec: 'mp4a.40.2',
        channelCount: 2,
        audioSampleRate: 44100,
        refSampleDuration: ref,
        timescale: 1000,
        duration: 0,
        id: 2,
        config: [0x12, 0x10]
    });
    for (const batch of batches) {
        remuxer.remux(track(batch), null, true);
    }
    return { remuxer, segments };
}

function printSegment(name, segment) {
    const marks = marksOf(segment);
    const info = segment.info;
    console.log(name + '-begin ' + info.beginDts);
    console.log(name + '-end ' + info.endDts);
    console.log(name + '-first ' + info.firstSample.dts);
    console.log(name + '-last ' + info.lastSample.dts);
    console.log(name + '-count ' + segment.sampleCount);
    console.log(name + '-head ' + marks[0]);
    console.log(name + '-tail ' + marks[marks.length - 1]);
}

const late = feed([
    [sample(0, 1), sample(Math.round(ref), 2)],
    [sample(1000, 9)]
]);
printSegment('pair', late.segments[0]);
printSegment('late', late.segments[1]);
const list = late.remuxer._audioSegmentInfoList;
for (const ms of [10, 500, 1000]) {
    console.log('ask-' + ms + ' ' + list.getLastSampleBefore(ms).dts);
}

const small = feed([
    [sample(0, 1), sample(Math.round(ref), 2)],
    [sample(Math.round(ref) + 50, 3)]
]);
printSegment('small', small.segments[1]);

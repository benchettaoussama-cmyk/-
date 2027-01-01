package dz.benchetta.remote.net;

import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** ما يكفي من Protocol Buffers لبروتوكول تلفاز أندرويد. */
final class Proto {
    private final ByteArrayOutputStream o = new ByteArrayOutputStream();
    private static void varint(ByteArrayOutputStream o, long v) { while ((v & ~127L) != 0) { o.write((int) (v & 127 | 128)); v >>>= 7; } o.write((int) v); }
    Proto num(int field, long v) { varint(o, (long) field << 3); varint(o, v); return this; }
    Proto bytes(int field, byte[] b) { varint(o, (long) field << 3 | 2); varint(o, b.length); o.write(b, 0, b.length); return this; }
    Proto str(int field, String s) { return bytes(field, s.getBytes(StandardCharsets.UTF_8)); }
    Proto msg(int field, Proto p) { return bytes(field, p.o.toByteArray()); }
    byte[] raw() { return o.toByteArray(); }
    /** الرسالة مسبوقة بطولها. */
    byte[] framed() { ByteArrayOutputStream f = new ByteArrayOutputStream(); varint(f, o.size()); byte[] b = raw(); f.write(b, 0, b.length); return f.toByteArray(); }

    static byte[] read(InputStream in) throws IOException {
        long n = 0; int shift = 0, c;
        do { c = in.read(); if (c < 0) throw new EOFException("أغلق التلفاز الاتصال"); n |= (long) (c & 127) << shift; shift += 7; } while ((c & 128) != 0 && shift < 35);
        if (n < 0 || n > 1 << 20) throw new IOException("رسالة أطول من المعقول");
        byte[] b = new byte[(int) n]; int at = 0;
        while (at < b.length) { int r = in.read(b, at, b.length - at); if (r < 0) throw new EOFException(); at += r; }
        return b;
    }

    /** قارئ حقول: بعد next() تكون القيمة في num أو bytes. */
    static final class Reader {
        private final byte[] b; private int at;
        int field; long num; byte[] bytes;
        Reader(byte[] b) { this.b = b; }
        private long varint() throws IOException { long v = 0; for (int s = 0; s < 64; s += 7) { if (at >= b.length) throw new EOFException(); int c = b[at++]; v |= (long) (c & 127) << s; if ((c & 128) == 0) return v; } throw new IOException("varint"); }
        boolean next() throws IOException {
            if (at >= b.length) return false;
            long k = varint(); field = (int) (k >>> 3); num = 0; bytes = null; int n;
            switch ((int) (k & 7)) {
                case 0: num = varint(); return true;
                case 1: n = 8; break;
                case 5: n = 4; break;
                case 2: { long l = varint(); if (l < 0 || l > b.length - at) throw new EOFException(); n = (int) l; break; }
                default: throw new IOException("نوع حقل غير معروف");
            }
            if (at + n > b.length) throw new EOFException();
            bytes = java.util.Arrays.copyOfRange(b, at, at + n); at += n; return true;
        }
        /** محتوى الحقل المطلوب أو null. */
        static byte[] find(byte[] m, int f) throws IOException { Reader r = new Reader(m); while (r.next()) if (r.field == f && r.bytes != null) return r.bytes; return null; }
        static long findNum(byte[] m, int f) throws IOException { Reader r = new Reader(m); while (r.next()) if (r.field == f && r.bytes == null) return r.num; return 0; }
    }
}

package dz.benchetta.remote.net;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.Signature;
import java.security.cert.Certificate;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import javax.net.ssl.KeyManager;
import javax.net.ssl.KeyManagerFactory;

/** شهادة الهاتف التي يتعرف بها تلفاز أندرويد عليه. تُولَّد مرة على الجهاز نفسه وتبقى في ملفات التطبيق الخاصة. */
public final class Identity {
    private static final char[] PASS = "remote".toCharArray(); // الحماية من عزل ملفات التطبيق لا من هذه الكلمة
    public final KeyManager[] keys;
    public final X509Certificate cert;
    final java.security.PrivateKey key;

    private Identity(KeyStore ks) throws GeneralSecurityException {
        KeyManagerFactory f = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        f.init(ks, PASS); keys = f.getKeyManagers(); cert = (X509Certificate) ks.getCertificate("me"); key = (java.security.PrivateKey) ks.getKey("me", PASS);
    }
    public static synchronized Identity load(File dir, String name) throws IOException {
        File f = new File(dir, name + ".p12");
        try {
            KeyStore ks = KeyStore.getInstance("PKCS12");
            if (f.exists()) try (InputStream in = new FileInputStream(f)) { ks.load(in, PASS); return new Identity(ks); } catch (IOException | GeneralSecurityException bad) { ks = KeyStore.getInstance("PKCS12"); }
            KeyPairGenerator g = KeyPairGenerator.getInstance("RSA"); g.initialize(2048); KeyPair kp = g.generateKeyPair();
            ks.load(null, null); ks.setKeyEntry("me", kp.getPrivate(), PASS, new Certificate[] { selfSign(kp, name) });
            File tmp = new File(dir, name + ".tmp");
            try (OutputStream o = new FileOutputStream(tmp)) { ks.store(o, PASS); }
            if (!tmp.renameTo(f)) throw new IOException("تعذر حفظ الشهادة");
            return new Identity(ks);
        } catch (GeneralSecurityException e) { throw new IOException(e); }
    }

    /* شهادة X.509 v3 بترميز DER: لا توفر أندرويد واجهة عامة لتوليدها */
    private static byte[] der(int tag, byte[]... parts) {
        ByteArrayOutputStream b = new ByteArrayOutputStream(); for (byte[] p : parts) b.write(p, 0, p.length);
        int n = b.size(); ByteArrayOutputStream o = new ByteArrayOutputStream(); o.write(tag);
        if (n < 128) o.write(n); else if (n < 256) { o.write(0x81); o.write(n); } else { o.write(0x82); o.write(n >> 8); o.write(n); }
        o.write(b.toByteArray(), 0, n); return o.toByteArray();
    }
    private static X509Certificate selfSign(KeyPair kp, String cn) throws GeneralSecurityException {
        byte[] alg = der(0x30, new byte[] { 6, 9, 0x2a, (byte) 0x86, 0x48, (byte) 0x86, (byte) 0xf7, 0x0d, 1, 1, 11, 5, 0 }); // sha256WithRSA
        byte[] name = der(0x30, der(0x31, der(0x30, new byte[] { 6, 3, 0x55, 4, 3 }, der(0x0c, cn.getBytes(StandardCharsets.UTF_8)))));
        byte[] time = der(0x30, der(0x17, "240101000000Z".getBytes(StandardCharsets.US_ASCII)), der(0x17, "490101000000Z".getBytes(StandardCharsets.US_ASCII)));
        byte[] tbs = der(0x30, der(0xa0, new byte[] { 2, 1, 2 }), der(2, BigInteger.valueOf(1000).toByteArray()), alg, name, time, name, kp.getPublic().getEncoded());
        Signature s = Signature.getInstance("SHA256withRSA"); s.initSign(kp.getPrivate()); s.update(tbs);
        byte[] cert = der(0x30, tbs, alg, der(3, new byte[] { 0 }, s.sign()));
        return (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(cert));
    }
}

// 无需 Gradle 的 Android APK 构建脚本（纯 Android build-tools + JDK）
// 用法：node android/build.mjs
// 产物：android/dist/xiaomengbao-<version>.apk
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SDK = process.env.ANDROID_SDK || 'E:/JDK';
const BT = fs.existsSync(path.join(SDK, 'build-tools/36.0.0')) ? path.join(SDK, 'build-tools/36.0.0') : path.join(SDK, 'build-tools/36.1.0');
const ANDROID_JAR = fs.existsSync(path.join(SDK, 'platforms/android-36.1/android.jar'))
  ? path.join(SDK, 'platforms/android-36.1/android.jar')
  : path.join(SDK, 'platforms/android-36/android.jar');
const JDK = process.env.JAVA_HOME || 'E:/jabba/current';
const JAVA = path.join(JDK, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
const JAVAC = path.join(JDK, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac');
const JAR = path.join(JDK, 'bin', process.platform === 'win32' ? 'jar.exe' : 'jar');
const KEYTOOL = path.join(JDK, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool');
const AAPT2 = path.join(BT, 'aapt2' + (process.platform === 'win32' ? '.exe' : ''));
const ZIPALIGN = path.join(BT, 'zipalign' + (process.platform === 'win32' ? '.exe' : ''));
const D8_JAR = path.join(BT, 'lib', 'd8.jar');
const APKSIGNER_JAR = path.join(BT, 'lib', 'apksigner.jar');

const VERSION = '1.2.4';
// 把最新引擎打包进 assets（单机版在手机本地注入）
fs.copyFileSync(path.join(HERE, '..', 'zmxy_assistant_ext', 'inject', 'bot_bundle.js'), path.join(HERE, 'assets', 'bot_bundle.js'));
const BUILD = path.join(HERE, 'build');
const OUT = path.join(HERE, 'dist');
const KS = path.join(HERE, 'keystore', 'debug.jks');

function run(label, cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: 'pipe', encoding: 'utf8', ...opts });
  if (r.status !== 0) {
    console.error(`\n[FAIL] ${label}\n  ${cmd} ${args.join(' ')}\n--- stdout ---\n${r.stdout || ''}\n--- stderr ---\n${r.stderr || ''}`);
    process.exit(1);
  }
  const out = ((r.stdout || '') + (r.stderr || '')).trim();
  console.log(`[ok] ${label}${out ? ' · ' + out.split('\n').slice(-2).join(' | ').slice(0, 200) : ''}`);
  return out;
}

fs.rmSync(BUILD, { recursive: true, force: true });
fs.mkdirSync(path.join(BUILD, 'gen'), { recursive: true });
fs.mkdirSync(path.join(BUILD, 'obj'), { recursive: true });
fs.mkdirSync(path.join(BUILD, 'dex'), { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

// 1) 资源编译
run('aapt2 compile', AAPT2, ['compile', '--dir', path.join(HERE, 'res'), '-o', path.join(BUILD, 'res.zip')]);

// 2) 资源链接（生成含资源+manifest+assets 的 apk 与 R.java）
run('aapt2 link', AAPT2, [
  'link', '-o', path.join(BUILD, 'base.apk'),
  '-I', ANDROID_JAR,
  '--manifest', path.join(HERE, 'AndroidManifest.xml'),
  '-R', path.join(BUILD, 'res.zip'),
  '--java', path.join(BUILD, 'gen'),
  '-A', path.join(HERE, 'assets').replace(/\\/g, '/'),
  '--auto-add-overlay',
]);

// 3) javac
function walk(dir, suf) {
  const acc = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) acc.push(...walk(p, suf));
    else if (e.name.endsWith(suf)) acc.push(p);
  }
  return acc;
}
const javaFiles = [...walk(path.join(HERE, 'src'), '.java'), ...walk(path.join(BUILD, 'gen'), '.java')];
run('javac', JAVAC, ['-encoding', 'UTF-8', '-source', '8', '-target', '8', '-classpath', ANDROID_JAR, '-d', path.join(BUILD, 'obj'), ...javaFiles]);

// 4) d8 → classes.dex
const classFiles = walk(path.join(BUILD, 'obj'), '.class');
run('d8', JAVA, ['-cp', D8_JAR, 'com.android.tools.r8.D8', '--release', '--lib', ANDROID_JAR, '--min-api', '24', '--output', path.join(BUILD, 'dex'), ...classFiles]);

// 5) 把 classes.dex 塞进 apk
run('add classes.dex', JAR, ['--update', '--file', path.join(BUILD, 'base.apk'), '-C', path.join(BUILD, 'dex'), 'classes.dex']);

// 6) zipalign
run('zipalign', ZIPALIGN, ['-f', '-p', '4', path.join(BUILD, 'base.apk'), path.join(BUILD, 'aligned.apk')]);

// 7) 签名（首次生成 debug 密钥）
if (!fs.existsSync(KS)) {
  fs.mkdirSync(path.dirname(KS), { recursive: true });
  run('keytool', KEYTOOL, ['-genkeypair', '-keystore', KS, '-storepass', 'android', '-alias', 'androiddebugkey', '-keypass', 'android', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Android Debug,O=Android,C=US']);
}
const finalApk = path.join(OUT, `xiaomengbao-${VERSION}.apk`);
run('apksigner sign', JAVA, ['-jar', APKSIGNER_JAR, 'sign', '--ks', KS, '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--ks-key-alias', 'androiddebugkey', '--out', finalApk, path.join(BUILD, 'aligned.apk')]);
run('apksigner verify', JAVA, ['-jar', APKSIGNER_JAR, 'verify', '--print-certs', finalApk]);
console.log('\nAPK ->', finalApk, fs.statSync(finalApk).size, 'bytes');

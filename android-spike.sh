#!/bin/bash
# ToolCrate Android spike: install JDK + Android SDK/NDK, init Tauri Android, build arm64 debug APK.
export HOME=/home/hatch
# Java tools ignore env proxies, and the JDK crashes on the egress proxy's 407
# challenge — so Java goes through the local relay on 127.0.0.1:18080, which
# injects Proxy-Authorization preemptively (see ~/workspace/tools/local-proxy-relay.py).
export JAVA_TOOL_OPTIONS="-Djava.net.preferIPv4Stack=true -Dhttp.proxyHost=127.0.0.1 -Dhttp.proxyPort=18080 -Dhttps.proxyHost=127.0.0.1 -Dhttps.proxyPort=18080 -Dhttp.nonProxyHosts=localhost -Dhttps.nonProxyHosts=localhost"
mkdir -p ~/.gradle
cat > ~/.gradle/gradle.properties <<'GEOF'
systemProp.java.net.preferIPv4Stack=true
systemProp.http.proxyHost=127.0.0.1
systemProp.http.proxyPort=18080
systemProp.https.proxyHost=127.0.0.1
systemProp.https.proxyPort=18080
systemProp.http.nonProxyHosts=localhost
systemProp.https.nonProxyHosts=localhost
GEOF
# The egress proxy MITMs TLS with the Hatch Sandbox Egress CA — trust it in the JDK.
~/jdks/jdk17/bin/keytool -importcert -noprompt -trustcacerts -alias hatch-egress \
  -file /usr/local/share/ca-certificates/hatch-egress-ca.crt \
  -keystore ~/jdks/jdk17/lib/security/cacerts -storepass changeit 2>/dev/null || true
mkdir -p ~/jdks ~/android-sdk
cd /tmp

# 1. JDK 17 (Temurin)
if [ ! -d ~/jdks/jdk17 ]; then
  curl -sL -o jdk17.tar.gz "https://api.adoptium.net/v3/binary/latest/17/ga/linux/x64/jdk/hotspot/normal/eclipse" || exit 1
  mkdir -p ~/jdks/jdk17 && tar xzf jdk17.tar.gz -C ~/jdks/jdk17 --strip-components=1 || exit 1
fi
export JAVA_HOME=~/jdks/jdk17
export PATH=$JAVA_HOME/bin:$PATH
java -version

# 2. Android command-line tools
export ANDROID_HOME=~/android-sdk
if [ ! -d $ANDROID_HOME/cmdline-tools/latest ]; then
  curl -sL -o cmdtools.zip "https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip" || exit 1
  mkdir -p $ANDROID_HOME/cmdline-tools/latest
  cd $ANDROID_HOME/cmdline-tools && unzip -q -o /tmp/cmdtools.zip && mv cmdline-tools/* latest/ 2>/dev/null; cd /tmp
fi
export PATH=$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH

# 3. SDK packages + NDK
yes | sdkmanager --licenses >/dev/null 2>&1
sdkmanager "platform-tools" "platforms;android-35" "build-tools;35.0.0" "ndk;27.0.12077973" || exit 1
ls $ANDROID_HOME/ndk/

# 4. Rust Android targets
export PATH=~/.cargo/bin:$PATH
rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android i686-linux-android || exit 1

# 5. Tauri Android init + build (arm64 debug APK — installable, debug-signed)
cd ~/workspace/toolcrate
export NDK_HOME=$ANDROID_HOME/ndk/27.0.12077973
export ANDROID_NDK_HOME=$NDK_HOME
[ -d node_modules ] || npm install
npx tauri android init || exit 1
npx tauri android build --debug --apk --target aarch64 || exit 1
find src-tauri/gen/android -name "*.apk" -exec ls -la {} \;
echo "ANDROID SPIKE DONE"

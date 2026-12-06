#!/bin/bash
# ToolCrate Android RELEASE build (universal APK, signed via keystore.properties).
export HOME=/home/hatch
export JAVA_HOME=~/jdks/jdk17
export ANDROID_HOME=~/android-sdk
export NDK_HOME=$ANDROID_HOME/ndk/27.0.12077973
export ANDROID_NDK_HOME=$NDK_HOME
export JAVA_TOOL_OPTIONS="-Djava.net.preferIPv4Stack=true -Dhttp.proxyHost=127.0.0.1 -Dhttp.proxyPort=18080 -Dhttps.proxyHost=127.0.0.1 -Dhttps.proxyPort=18080 -Dhttp.nonProxyHosts=localhost -Dhttps.nonProxyHosts=localhost"
export PATH=$JAVA_HOME/bin:~/.cargo/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH
~/jdks/jdk17/bin/keytool -delete -alias hatch-egress -keystore ~/jdks/jdk17/lib/security/cacerts -storepass changeit 2>/dev/null
~/jdks/jdk17/bin/keytool -importcert -noprompt -trustcacerts -alias hatch-egress -file /usr/local/share/ca-certificates/hatch-egress-ca.crt -keystore ~/jdks/jdk17/lib/security/cacerts -storepass changeit 2>/dev/null
cd ~/workspace/toolcrate && npx tauri android build --apk
echo "EXIT=$?"
find src-tauri/gen/android -name "*release.apk" -exec ls -la {} \;
echo "ANDROID UNIVERSAL RELEASE DONE"

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "pro.mangust.tesla"
    compileSdk = 35

    defaultConfig {
        applicationId = "pro.mangust.tesla"
        minSdk = 32
        targetSdk = 35
        versionCode = 14
        versionName = "1.3.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        create("mangust") {
            val ks = rootProject.file("keystore/mangustpro.jks")
            if (ks.exists()) {
                storeFile = ks
                storePassword = System.getenv("MANGUST_STORE_PASS") ?: "mangustpro2026"
                keyAlias = "mangustpro"
                keyPassword = System.getenv("MANGUST_KEY_PASS") ?: "mangustpro2026"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            val ks = rootProject.file("keystore/mangustpro.jks")
            if (ks.exists()) signingConfig = signingConfigs.getByName("mangust")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            applicationIdSuffix = ""
            val ks = rootProject.file("keystore/mangustpro.jks")
            if (ks.exists()) signingConfig = signingConfigs.getByName("mangust")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        resources {
            excludes += setOf(
                "META-INF/LICENSE*",
                "META-INF/NOTICE*",
                "META-INF/DEPENDENCIES",
                "META-INF/versions/9/OSGI-INF/MANIFEST.MF"
            )
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.java-websocket:Java-WebSocket:1.5.7")
    implementation("org.bouncycastle:bcpkix-jdk18on:1.79")
    implementation("org.conscrypt:conscrypt-android:2.5.3")
    implementation("com.github.MuntashirAkon:libadb-android:3.1.1") {
        exclude(group = "org.bouncycastle", module = "bcprov-jdk15to18")
    }
    implementation("com.alphacephei:vosk-android:0.3.47")
}

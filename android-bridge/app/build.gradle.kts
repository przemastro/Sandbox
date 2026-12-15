plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.qaorchestrator.androidbridge"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.qaorchestrator.androidbridge"
        minSdk = 30
        targetSdk = 35
        versionCode = 2
        versionName = "1.1.0"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("org.java-websocket:Java-WebSocket:1.5.7")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}

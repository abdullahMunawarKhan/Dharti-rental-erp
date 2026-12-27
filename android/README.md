# Dharti Kisan: the farmer's Android app

React Native + Expo (SDK 58), plain JavaScript. App id `in.dharti.kisan`. Hindi first, with an English switch.

| Screen | What it does |
|---|---|
| Login | Phone + 6-digit PIN. First time: sign up. Accounts made on the website have no PIN: use the SMS code. |
| Home | Book a machine, book by talking (calls the AI number), next booking, amount due |
| Book | Machine, field, day, free machines per time slot, amount, estimated cost. Small tools: collect and return day. |
| Bookings | Progress, arrival time, change or cancel, accept or reject a change offered by the staff |
| Bills | The khata: bills, payments, dues |
| Account | Saved fields, language, log out |

After a call with the assistant, the app shows "Your phone booking: is this correct?".

**Data:** reads come straight from Supabase (its rules show a farmer only their own rows) and update live.
Writes go to FastAPI (`/farmer/*`, `/auth/farmer-signup`). The last loaded data is kept on the phone, so the app opens without internet.

## Build the APK (Windows)

Needs Node 22, JDK 17 and the Android SDK (`ANDROID_HOME`).

```bash
cd android
npm install
cp .env.example .env.local        # fill in; publishable key only, these values go into the APK
npx expo prebuild -p android      # makes android/android (generated, not in Git)
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
# result: app/build/outputs/apk/release/app-release.apk
```

After changing only `.env.local`, first run `./gradlew :app:createBundleReleaseJsAndAssets --rerun`, or the APK keeps the old values.

If the build stops with `ninja: error: mkdir(...)`, the paths are too long for Windows: put `ninja.exe` 1.12 or newer
(from the ninja-build releases on GitHub) in `android/.tools/` and add `-I ../long-paths.gradle` to the gradlew command.

The APK is signed with the debug key: fine for installing directly, not for the Play Store.

## Reaching the server from a phone

Reading works anywhere. Booking and sign-up need the FastAPI server. Set its address on the login screen
("Server address"); no rebuild needed.

- **USB cable:** `adb reverse tcp:8000 tcp:8000`, and keep `http://localhost:8000`.
- **Same Wi-Fi:** run the server with `--host 0.0.0.0` and use `http://<laptop IP>:8000`.
- **Deployed server:** its https address. Put it in `.env.local` before building, so farmers never see this.

## Quick look in a browser

```bash
npm install --no-save react-dom@19.3.0 react-native-web
npx expo start --web --port 8081
```

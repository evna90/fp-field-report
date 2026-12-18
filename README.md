# FP Field Report

FP Field Report adalah aplikasi Android untuk mencatat kunjungan lapangan dalam bahasa Indonesia. Pengguna bisa membuat profil, mengisi laporan, menyimpan foto, dan mengekspor PDF dalam mode pesawat. Aplikasi tidak memerlukan akun atau server.

**Android 10+ · Versi 1.0.3 · [Lisensi MIT](LICENSE)**

## Alur kunjungan

1. Buat profil lalu mulai laporan baru. Pilih lokasi dan satu atau beberapa kegiatan.
2. Tambahkan catatan, foto atau posisi GPS sesuai kebutuhan. Draft dapat dilanjutkan setelah aplikasi ditutup.
3. Tinjau dan finalisasi laporan. Revisi berikutnya disimpan bersama versi lama.
4. Simpan PDF, pilih lampiran teknis atau salin ringkasan. Pengiriman ke aplikasi lain dilakukan oleh pengguna.
5. Buat cadangan terenkripsi dari menu Profil. Simpan berkas dan frasa sandinya secara terpisah.

## Membangun APK

Siapkan Git, Node.js 24, JDK 21, Android SDK Platform 36 dan Build Tools 36.0.0. Atur `JAVA_HOME` dan `ANDROID_HOME`. Build pertama memerlukan internet untuk mengunduh dependensi.

```sh
git clone https://github.com/evna90/fp-field-report.git
cd fp-field-report
npm ci
npm run build
npx cap sync android
cd android
```

Di Linux atau macOS jalankan `./gradlew :app:assembleDebug`. Di PowerShell gunakan `.\gradlew.bat :app:assembleDebug`. APK akan tersedia di `android/app/build/outputs/apk/debug/app-debug.apk`. Untuk perubahan web, ulangi build Vite, sinkronisasi Capacitor dan build Android.

Build debug menggunakan kunci di mesin pengembang. Android dapat menolak pembaruan dengan kunci berbeda. Uji pada perangkat terpisah dan verifikasi pemulihan cadangan sebelum mengganti instalasi yang berisi data penting.

## Pengujian

Jalankan dari akar proyek setelah membangun APK. Siapkan Chromium, unzip dan Poppler (`pdftotext`, `pdffonts`, `pdfimages`). Tetapkan variabel lingkungan `CHROMIUM` jika browser berada di luar `/usr/bin/chromium`.

```sh
npm run lint
npm test
node tests/verify-pdf.js
node tests/verify-apk.js
npm run test:e2e
```

`npm test` membuat contoh PDF dengan data simulasi di `docs/samples/`. Tes browser menggunakan aset dari APK tanpa jaringan. Untuk mencoba tampilan di browser selama pengembangan, jalankan `npm run dev`. Browser menggunakan IndexedDB, sementara Android menggunakan SQLite dan plugin native.

### Pengujian di emulator Android

Gunakan AVD kosong khusus pengujian, aktifkan mode pesawat dan matikan Wi-Fi. Siapkan `adb` dari Android SDK Platform Tools. Ganti `emulator-5554` dengan serial AVD yang sesuai. Dari direktori `android` jalankan `./gradlew :app:assembleDebugAndroidTest` atau perintah setara di Windows. Kembali ke akar proyek untuk menjalankan perintah berikut.

```sh
adb -s emulator-5554 install android/app/build/outputs/apk/debug/app-debug.apk
adb -s emulator-5554 install android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb -s emulator-5554 shell am instrument -w id.fixparking.fieldreport.test/androidx.test.runner.AndroidJUnitRunner
adb -s emulator-5554 shell am start -n id.fixparking.fieldreport/.MainActivity
node tests/android-launch.js emulator-5554
node tests/android-flow.js emulator-5554
```

Tes alur membuat profil fiktif, menghentikan proses, membuka ulang draft dan memeriksa pratinjau PDF. Tes ini mengubah data di AVD. Jangan gunakan perangkat kerja.

## Struktur proyek

| Lokasi | Fungsi |
|---|---|
| [src](src) | Antarmuka, konfigurasi formulir dan aturan kunjungan |
| [src/database](src/database) | Penyimpanan dan migrasi |
| [src/reports](src/reports) | Pembuatan PDF |
| [src/services](src/services) | Kamera, lokasi, ekspor dan cadangan |
| [android](android) | Proyek Capacitor, pemilih berkas dan pratinjau PDF native |
| [tests](tests) | Tes aturan, browser, APK dan emulator |

## Data dan kontribusi

Izin kamera dan lokasi diminta saat dibutuhkan. Enkripsi cadangan berlaku pada berkas `.fpb`. PDF yang diekspor dan basis data lokal tidak mendapat enkripsi tersebut. Untuk uji coba gunakan data fiktif. Jangan mengunggah data pengguna, kredensial, kunci penandatanganan atau cadangan ke GitHub.

Sebelum mengirim perubahan, jalankan lint dan tes yang relevan. Saat melaporkan kendala Android, sertakan versi Android, versi WebView, serta langkah reproduksi dengan data simulasi.

## Lisensi

Kode asli aplikasi tersedia di bawah [lisensi MIT](LICENSE). Komponen pihak ketiga mengikuti [lisensinya masing-masing](docs/THIRD_PARTY.md). Nama dan merek yang tampil di aplikasi tetap milik pemiliknya. Jika membuat distribusi sendiri, periksa identitas aplikasi dan templat PDF sebelum membagikannya.

Pengaturan `"private": true` di `package.json` mencegah penerbitan paket ke registri npm. Kode dapat diunduh dan digunakan sesuai lisensi MIT.

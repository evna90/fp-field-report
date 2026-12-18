export const activities = [
  "Canvassing",
  "Kunjungan awal",
  "Meeting",
  "Site survey",
  "Presentasi",
  "Negosiasi",
  "Follow up",
  "Closing",
  "Project handover",
  "Monitoring",
  "Lainnya",
];
export const categories = [
  "Perkantoran",
  "Pusat belanja",
  "Rumah sakit",
  "Perumahan",
  "Kampus",
  "Hotel",
  "Apartemen",
  "Pasar",
  "Event",
  "Wisata",
  "Lainnya",
];
export const plans = {
  A: "Barrier Gate + Standing RFID • OTP, MemberTap",
  B: "Barrier Gate + Manless • cek arah dan jumlah per jalur",
  C: "Barrier Gate + Manless + LPR",
  D: "Barrier Gate All-in-One + LPR + signage",
  E: "Barrier Gate + Long Range RFID",
};
const products = [
  ...Object.keys(plans).map((x) => "Trafix " + x),
  "Trafix Go",
  "Trafix Now",
  "Trafix Valet",
  "FixLiving",
  "FixPoint",
  "CCTV AI",
  "Lainnya",
];
const devices =
  "Barrier Gate|Extension|Manless In|Manless Out|RFID pendek|RFID panjang|CCTV|LPR/ANPR|NVR|Switch/PoE|PC server|POS|Printer|Scanner|UPS|Loop detector|Signage|Lainnya";
export const unknown = ["Belum diketahui", "Tidak tersedia", "Tidak relevan"];
const presence = "Ada|Tidak|Belum diperiksa";
export const groupNames = {
  contacts: "Kontak",
  vehicles: "Kendaraan",
  gates: "Jalur",
  existing: "Perangkat eksisting",
  proposed: "Kebutuhan baru",
  photos: "Foto",
};
export const locationFields = {
  locationName: "Nama lokasi *",
  category: ["Kategori *", categories.join("|")],
  city: "Kabupaten/kota",
  province: "Provinsi",
  address: "Alamat",
  landmark: "Patokan",
};
const equipment = {
  device: ["Jenis perangkat", devices],
  qty: ["Jumlah", "integer"],
  gateId: ["Jalur", "gate"],
};
export function repeated(key, r, v) {
  const survey = v.activities.includes("Site survey");
  return {
    contacts: {
      name: "Nama kontak",
      role: "Jabatan",
      division: "Bagian",
      phone: ["Telepon / WA", "tel"],
      email: ["Email", "email"],
      decision: "Peran keputusan",
      coord: ["Sertakan untuk koordinasi Produksi", "check"],
    },
    vehicles: {
      kind: ["Jenis kendaraan", "Mobil|Motor|Bus|Truk|Sepeda|Lainnya"],
      capacity: ["Kapasitas (petak)", "integer"],
      volume: ["Volume (kendaraan)", "integer"],
      period: "Periode volume",
      ...(v.free === "Ya"
        ? {}
        : {
            tariff: ["Tarif", "Flat|Progresif"],
            price: ["Tarif awal (Rp)", "integer"],
            ...(r.tariff === "Progresif"
              ? {
                  duration: "Durasi awal",
                  extra: ["Tambahan (Rp)", "integer"],
                  interval: "Interval",
                  maximum: ["Maksimum (Rp)", "integer"],
                }
              : {}),
          }),
    },
    gates: {
      name: "Nama jalur",
      direction: ["Arah", "Masuk|Keluar|Dua arah"],
      vehicle: "Jenis kendaraan",
      width: ["Lebar (m)", "decimal"],
      surface: "Permukaan",
      slope: "Kemiringan",
      island: "Pulau",
      booth: "Pos",
      canopy: "Kanopi",
      drain: "Drainase",
      barrier: "Hambatan",
      point: "Titik perangkat",
    },
    existing: {
      ...equipment,
      model: "Merek / model",
      condition: "Kondisi",
      owner: "Pemilik",
      reuse: "Potensi pakai ulang",
    },
    proposed: {
      ...equipment,
      unit: "Satuan",
      reason: "Alasan",
      supplier: "Penyedia",
      status: ["Status", "Usulan|Disepakati|Perlu verifikasi"],
    },
    photos: {
      category: [
        "Kategori foto",
        "Tampak depan|Area parkir|Masuk|Keluar|Pos|Perangkat|Listrik|Server|Sipil|Titik pemasangan|Meeting|Lainnya",
      ],
      caption: "Keterangan",
      ...(survey
        ? { gateId: ["Jalur", "gate"], equipmentId: ["Perangkat", "device"] }
        : {}),
      include: ["Sertakan di laporan internal", "check"],
      ...(survey && r.category !== "Meeting"
        ? { technical: ["Pilih untuk Produksi", "check"] }
        : {}),
    },
  }[key];
}
export function sections(v) {
  const met = v.result === "Bertemu",
    a = v.activities,
    survey = a.includes("Site survey");
  const groups = [
    [
      "Waktu dan lokasi",
      {
        start: ["Mulai *", "datetime-local"],
        end: ["Selesai", "datetime-local"],
        ...locationFields,
      },
      "contacts",
    ],
    [
      "Kegiatan dan hasil",
      {
        activities: ["Kegiatan *", "multi", activities],
        purpose: "Tujuan",
        team: "Anggota tim",
        result: ["Hasil *", "Bertemu|Tidak bertemu|Observasi saja"],
        ...(met ? { pic: "Pihak ditemui / peserta" } : {}),
        ...(v.result === "Tidak bertemu"
          ? {
              reason: [
                "Alasan",
                "PIC tidak ada|Akses ditolak|Perlu janji|Lokasi tutup|Lainnya",
              ],
            }
          : {}),
        notes: ["Hasil singkat / observasi", "area"],
        obstacle: "Kendala",
      },
    ],
  ];
  const seen = new Set();
  const detail = [
    {
      observations: "Kondisi yang terlihat",
      system: "Sistem parkir / akses",
      lead: "Siapa yang bisa dihubungi?",
      first: "Langkah awal",
    },
    met ? { need: "Kebutuhan awal", offer: "Cara mengajukan penawaran" } : {},
    {
      agenda: "Agenda meeting",
      problem: "Masalah",
      ...(met
        ? {
            need: "Kebutuhan",
            solution: "Solusi dibahas",
            decision: "Keputusan",
            open: "Poin terbuka",
            commitments: "Komitmen tiap pihak",
          }
        : {}),
    },
    {},
    {
      material: "Materi / versi proposal",
      presented: "Produk disajikan",
      ...(met
        ? {
            feedback: "Tanggapan",
            questions: "Pertanyaan",
            changes: "Permintaan revisi",
          }
        : {}),
    },
    {
      aspect: "Aspek teknis / komersial",
      position: "Posisi awal",
      ...(met
        ? {
            request: "Permintaan",
            response: "Tanggapan BD",
            accepted: "Disepakati",
            pending: "Belum disepakati",
            approval: "Persetujuan yang diperlukan",
          }
        : {}),
    },
    {
      reference: "Rujukan sebelumnya",
      channel: "Kanal",
      ...(met ? { reply: "Respons" } : {}),
      progress: "Perkembangan",
      schedule: "Jadwal berikutnya",
    },
    met
      ? {
          closing: ["Status", "Lisan (bukan PKS)|Tertulis"],
          document: "Dokumen acuan",
          docDate: ["Tanggal dokumen", "date"],
          scope: "Ruang lingkup",
          duties: "Kewajiban tiap pihak",
          target: "Target pelaksanaan",
        }
      : {},
    {
      recipient: "Penerima",
      document: "Dokumen acuan",
      config: "Konfigurasi per jalur",
      scope: "Ruang lingkup",
      exclusions: "Pengecualian",
      ...(met
        ? { duties: "Kewajiban tiap pihak", promises: "Janji ke mitra" }
        : {}),
      target: "Target pelaksanaan",
      dependencies: "Ketergantungan",
      open: "Poin terbuka",
    },
    {
      actual: "Kondisi aktual",
      ...(met ? { complaint: "Keluhan" } : {}),
      impact: "Dampak",
      proof: "Bukti",
      action: "Tindakan awal",
      division: "Divisi tujuan",
      deadline: ["Tenggat", "date"],
    },
    { otherActivity: "Nama kegiatan *", description: "Uraian" },
  ];
  activities.forEach((name, i) => {
    if (!a.includes(name)) return;
    const fields = {};
    for (const [k, f] of Object.entries(detail[i]))
      if (!seen.has(k)) {
        fields[k] = f;
        seen.add(k);
      }
    if (Object.keys(fields).length) groups.push([name, fields]);
  });
  if (survey) {
    const specifics = {
      "Rumah sakit": {
        ambulance: "Akses ambulans",
        doctor: "Dokter",
        employee: "Karyawan",
        emergency: "IGD",
        special: "Jalur khusus",
      },
      Perumahan: {
        units: ["Unit total", "integer"],
        occupied: ["Unit terhuni", "integer"],
        residents: "Penghuni",
        guests: "Tamu",
        perHouse: "Kendaraan per rumah",
        portal: "Portal",
        cards: "Kartu",
        security: "Peran sekuriti",
      },
      Event: {
        eventStart: ["Awal event", "date"],
        eventEnd: ["Akhir event", "date"],
        peak: "Jam puncak",
        visitors: ["Estimasi pengunjung", "integer"],
        temporary: "Jalur sementara",
        install: "Bongkar pasang",
        eventPower: "Listrik event",
      },
      Wisata: {
        weekend: "Pola akhir pekan",
        bus: "Bus",
        season: "Musim ramai",
        ticket: "Hubungan tiket wisata",
      },
    };
    groups.push([
      "Site survey",
      {
        surveyType: ["Tingkat survei *", "Awal|Parsial|Lengkap"],
        ...(v.surveyType === "Parsial"
          ? { surveyIncomplete: "Bagian belum diperiksa *" }
          : {}),
        verify: ["Perlu verifikasi teknisi", "check"],
        confirmData: "Data perlu konfirmasi",
        ...(specifics[v.category] || { special: "Akses khusus" }),
      },
    ]);
    groups.push([
      "Operasional",
      {
        manager: ["Pengelolaan", "Sendiri|Vendor|Belum diketahui"],
        ...(v.manager === "Vendor"
          ? {
              vendor: "Nama vendor",
              vendorScheme: "Skema vendor",
              satisfaction: "Kepuasan",
              issues: "Masalah vendor",
              expiryType: [
                "Akhir kontrak",
                "Tanggal pasti|Bulan dan tahun|Perkiraan|Belum diketahui",
              ],
              ...(["Tanggal pasti", "Bulan dan tahun", "Perkiraan"].includes(
                v.expiryType,
              )
                ? {
                    expiry: [
                      "Waktu akhir kontrak",
                      v.expiryType === "Tanggal pasti"
                        ? "date"
                        : v.expiryType === "Perkiraan"
                          ? "text"
                          : "month",
                    ],
                  }
                : {}),
            }
          : {}),
        mode: ["Sistem", "Manual|Otomatis|Kombinasi"],
        hours: "Jam operasional",
        shifts: "Shift",
        staff: "Petugas per shift",
        payment: [
          "Pembayaran",
          "multi",
          ["Tunai", "QRIS", "E-money", "Lainnya"],
        ],
        member: "Member",
        exempt: "Kendaraan bebas biaya",
        free: ["Akses tanpa pungutan", "Ya|Tidak|Belum diketahui"],
      },
      "vehicles",
    ]);
    for (const [id, title] of [
      ["revenue", "Omzet"],
      ["cost", "Biaya"],
    ]) {
      if (id === "revenue" && v.free === "Ya") continue;
      const amount = v[id];
      groups.push([
        title,
        {
          [id]: [title + " (Rp)", "integer"],
          ...(present(amount) && !unknown.includes(amount)
            ? {
                [id + "Period"]: ["Periode *", "Harian|Bulanan|Rentang"],
                ...(v[id + "Period"] === "Rentang"
                  ? {
                      [id + "From"]: ["Dari *", "date"],
                      [id + "To"]: ["Sampai *", "date"],
                    }
                  : {}),
                [id + "Source"]: [
                  "Sumber *",
                  "Dokumen|Keterangan PIC|Observasi|Estimasi BD",
                ],
                [id + "Status"]: ["Status angka *", "Aktual|Estimasi"],
              }
            : {}),
        },
      ]);
    }
    groups.push(
      ["Akses fisik", {}, "gates"],
      [
        "Infrastruktur",
        {
          power: ["Listrik", presence],
          powerSource: "Sumber listrik",
          distance: ["Jarak kabel (m)", "decimal"],
          network: ["Internet / LAN", presence],
          server: ["Ruang server", presence],
          cable: ["Jalur kabel", presence],
          civil: ["Pekerjaan sipil", presence],
          marking: ["Marka", presence],
          sign: ["Rambu", presence],
          technicalNotes: "Pertanyaan teknis terbuka",
        },
      ],
      ["Inventaris", {}, "existing"],
      ["Usulan", {}, "proposed"],
    );
  }
  if (
    survey ||
    a.some((n) =>
      [
        "Meeting",
        "Presentasi",
        "Negosiasi",
        "Closing",
        "Project handover",
      ].includes(n),
    )
  ) {
    const fields = {
      ...(met
        ? {
            interest: ["Minat klien", "multi", products],
            deal: ["Komitmen disepakati", "multi", products],
          }
        : {}),
      recommend: ["Rekomendasi produk BD", "multi", products],
      review: ["Permintaan berbeda dari acuan, perlu ditinjau", "check"],
      scheme: [
        "Skema",
        "Belum ditentukan|OTP|Sewa|Standalone|Profit sharing|Revenue sharing|Hybrid",
      ],
    };
    Object.assign(
      fields,
      {
        OTP: { purchase: "Kebutuhan pembelian" },
        Sewa: { tenor: "Tenor" },
        Standalone: { owned: "Perangkat klien" },
        Hybrid: { hybrid: "Komponen hybrid *" },
      }[v.scheme],
    );
    if (v.scheme?.endsWith("sharing"))
      Object.assign(fields, {
        basis: "Dasar pembagian",
        portion: "Porsi tiap pihak",
        origin: "Sumber angka",
      });
    groups.push(["Produk dan skema", fields]);
  }
  groups.push(
    ["Dokumentasi", {}, "photos"],
    [
      "Tindak lanjut",
      {
        followType: ["Tindak lanjut *", "Ada|Menunggu|Tidak ada"],
        ...(v.followType === "Ada"
          ? {
              follow: "Tindakan *",
              owner: "Penanggung jawab",
              due: ["Tanggal *", "date"],
              scheduleType: ["Dasar jadwal *", "Usulan|Disepakati"],
              support: "Dukungan divisi",
              done: ["Selesai ditindaklanjuti", "check"],
            }
          : v.followType === "Menunggu"
            ? {
                trigger: "Pemicu peninjauan *",
                checkDate: ["Cek ulang", "date"],
              }
            : {}),
      },
    ],
    [
      "Penilaian internal",
      {
        rating: "Minat",
        urgency: "Urgensi",
        access: "Akses pengambil keputusan",
        budget: "Anggaran",
        competitor: "Pesaing",
        recommendation: "Rekomendasi BD",
        ...(v.user?.signature
          ? { signed: ["Sertakan gambar tanda tangan", "check"] }
          : {}),
      },
    ],
  );
  return groups;
}
export const present = (x) =>
  Array.isArray(x)
    ? x.length > 0
    : x != null && String(x).trim() !== "" && x !== false;
export function expand(fields, v) {
  const out = {};
  for (const [k, s] of Object.entries(fields)) {
    out[k] = Array.isArray(s) ? s : [s, "text"];
    if (
      k !== "activities" &&
      (v[k] === "Lainnya" || (Array.isArray(v[k]) && v[k].includes("Lainnya")))
    )
      out[k + "Other"] = [
        "Keterangan " + out[k][0].replace(" *", "") + " *",
        "text",
      ];
  }
  return out;
}

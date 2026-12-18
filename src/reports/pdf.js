import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import {
  sections,
  expand,
  repeated,
  present,
  groupNames,
} from "../config/fields.js";
import { labelDate, outcome, followText } from "../domain/visit.js";
import { b64, read } from "../database/store.js";
const techFields = new Set(
  "category categoryOther address city province landmark special temporary eventPower power powerSource distance network server cable civil marking sign technicalNotes verify confirmData duties target dependencies config exclusions recipient".split(
    " ",
  ),
);
const allowedRows = new Set(["contacts", "gates", "existing", "proposed"]);
const omit = new Set([
  "locationName",
  "activities",
  "pic",
  "result",
  "notes",
  "reason",
  "reasonOther",
  "start",
  "end",
  "follow",
  "owner",
  "due",
  "scheduleType",
  "signed",
  "followType",
  "trigger",
  "checkDate",
  "done",
]);
export function blocks(v, technical) {
  const out = [],
    gate = (id) => v.gates?.find((g) => g.id === id)?.name || "Lokasi";
  function lines(fields, row, filter) {
    return Object.entries(expand(fields, row))
      .filter(([k]) => filter(k) && present(row[k]))
      .map(([k, [label]]) => [
        label.replace(" *", ""),
        k === "gateId"
          ? gate(row[k])
          : Array.isArray(row[k])
            ? row[k].join(", ")
            : row[k] === true
              ? "Ya"
              : String(row[k]),
      ]);
  }
  for (const [title, fields, key] of sections(v)) {
    const rows = lines(fields, v, (k) =>
      technical ? techFields.has(k) : !omit.has(k),
    );
    if (rows.length) out.push([title, rows]);
    if (!key || key === "photos" || (technical && !allowedRows.has(key)))
      continue;
    const repeatedRows = [];
    for (const [i, row] of (v[key] || []).entries()) {
      if (technical && key === "contacts" && !row.coord) continue;
      const pairs = lines(
        repeated(key, row, v),
        row,
        (k) =>
          k !== "coord" &&
          (!technical ||
            key !== "contacts" ||
            ["name", "role", "phone", "email"].includes(k)),
      );
      if (pairs.length)
        repeatedRows.push([
          groupNames[key] + " " + (i + 1),
          pairs.map(([k, x]) => k + " — " + x).join("\n"),
        ]);
    }
    if (repeatedRows.length)
      out.push([
        groupNames[key] + " (" + repeatedRows.length + ")",
        repeatedRows,
      ]);
  }
  return out;
}
export function filename(v, technical) {
  return (
    [
      v.start.slice(0, 10),
      v.locationName.slice(0, 44),
      v.user.code.slice(0, 12),
      v.reportNo.split("-").pop(),
      "R" + String(v.rev).padStart(2, "0"),
      technical ? "Produksi" : "Internal",
    ]
      .join("_")
      .replace(/[^\w-]/g, "-") + ".pdf"
  );
}
export async function pdf(v, technical = false, load = read, font) {
  // Older WebViews can produce invalid Flate streams. Photos stay JPEG.
  const doc = new jsPDF({ compress: false, putOnlyUsedFonts: true });
  font =
    font ||
    new Uint8Array(
      await (await fetch("/brand/OpenSans-Regular.ttf")).arrayBuffer(),
    );
  doc.addFileToVFS("OpenSans.ttf", b64(font));
  doc.addFont("OpenSans.ttf", "OpenSans", "normal");
  doc.setFont("OpenSans", "normal");
  const missing = [];
  let y = 32;
  function page() {
    doc.addPage();
    y = 32;
  }
  function table(title, body) {
    if (!body.length) return;
    if (y > 246) page();
    autoTable(doc, {
      startY: y,
      theme: "plain",
      margin: { top: 32, left: 16, right: 16, bottom: 21 },
      styles: {
        font: "OpenSans",
        fontStyle: "normal",
        fontSize: 10,
        cellPadding: 2.1,
        overflow: "linebreak",
        textColor: [37, 43, 46],
      },
      headStyles: {
        fillColor: [44, 50, 53],
        textColor: [255, 255, 255],
        fontStyle: "normal",
      },
      alternateRowStyles: { fillColor: [246, 245, 241] },
      columnStyles: { 0: { cellWidth: 53 } },
      rowPageBreak: "avoid",
      head: [[{ content: title, colSpan: 2 }]],
      body,
    });
    y = doc.lastAutoTable.finalY + 4;
  }
  const base = [
    ["Lokasi", v.locationName],
    ["Tanggal", labelDate(v.start)],
  ];
  if (technical)
    base.push([
      "Keterangan",
      "Survei Awal • Perlu verifikasi Produksi. Bukan persetujuan instalasi.",
    ]);
  else {
    base.push(
      [
        "BD",
        [v.user.name, v.user.code, v.user.role, v.user.region]
          .filter(Boolean)
          .join(" · ") || "Belum tercatat",
      ],
      [
        "Waktu",
        v.start.slice(11) +
          " – " +
          (v.end || "").replace("T", " ") +
          " " +
          (v.zone || "") +
          " · " +
          (v.duration ?? "—") +
          " menit (" +
          v.source +
          ")",
      ],
      ["Kegiatan", v.activities.join(", ")],
    );
    if (v.pic) base.push(["Pihak ditemui", v.pic]);
    base.push(["Hasil", outcome(v)], ["Tindak lanjut", followText(v)]);
    if (v.gps?.status === "Berhasil")
      base.push([
        "GPS",
        v.gps.lat +
          ", " +
          v.gps.lng +
          " • " +
          (v.gps.accuracy == null
            ? "Akurasi tidak diketahui"
            : "±" + v.gps.accuracy + " m") +
          " • " +
          v.gps.time +
          "\nhttps://maps.google.com/?q=" +
          v.gps.lat +
          "," +
          v.gps.lng,
      ]);
  }
  table(technical ? "Lampiran Produksi" : "Laporan kunjungan BD", base);
  const content = blocks(v, technical);
  for (const [title, rows] of content)
    if (title !== "Penilaian internal") table(title, rows);
  let count = 0;
  for (const p of v.photos || []) {
    if (
      technical
        ? !p.technical ||
          p.category === "Meeting" ||
          !v.activities.includes("Site survey")
        : !p.include
    )
      continue;
    let data, props;
    try {
      data = await load(p.path);
      props = doc.getImageProperties(data);
    } catch {
      missing.push(p.id);
      table("Bukti tidak tersedia", [
        [p.category, p.caption || "File tidak ditemukan"],
      ]);
      count = 0;
      continue;
    }
    const gate = v.gates?.find((g) => g.id === p.gateId)?.name;
    const device = [...(v.existing || []), ...(v.proposed || [])].find(
      (d) => d.id === p.equipmentId,
    )?.device;
    const caption = [p.category, gate, device, p.origin, p.caption]
      .filter(Boolean)
      .join(" · ");
    doc.setFont("OpenSans", "normal").setFontSize(10);
    const lines = doc.splitTextToSize(caption, 174);
    if (count % 2 === 0 || y + 92 + lines.length * 4.3 > 274) {
      page();
      count = 0;
    }
    const ratio = Math.min(178 / props.width, 88 / props.height);
    const w = props.width * ratio,
      h = props.height * ratio;
    doc.addImage(data, "JPEG", (210 - w) / 2, y, w, h);
    y += h + 5;
    for (const line of lines) {
      if (y > 274) page();
      doc.text(line, 17, y);
      y += 4.3;
    }
    y += 5;
    count++;
  }
  if (!technical) {
    for (const [title, rows] of content)
      if (title === "Penilaian internal") table(title, rows);
    if (v.photos?.length) table("Penutup", [["Tindak lanjut", followText(v)]]);
    if (v.signed && v.user.signature) {
      try {
        const img = await load(v.user.signature),
          prop = doc.getImageProperties(img),
          scale = Math.min(60 / prop.width, 23 / prop.height);
        if (y > 235) page();
        doc.addImage(
          img,
          "JPEG",
          16,
          y,
          prop.width * scale,
          prop.height * scale,
        );
        doc
          .setFontSize(10)
          .text("Gambar tanda tangan BD • Tidak tersertifikasi", 16, y + 29);
      } catch {
        missing.push("Tanda tangan");
        table("Peringatan", [["Tanda tangan", "Berkas tidak tersedia"]]);
      }
    }
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setTextColor(36, 42, 46).setFontSize(15).text("FIX PARKING", 16, 17);
    doc.setFontSize(10).text("PT Cipta Sistem Solusindo", 16, 23);
    doc
      .setTextColor(135, 91, 14)
      .text(technical ? "PRODUKSI • INTERNAL" : "INTERNAL", 194, 17, {
        align: "right",
      });
    doc
      .setFontSize(9)
      .text(v.reportNo.slice(0, 55) + "   /   R" + v.rev, 194, 23, {
        align: "right",
      });
    doc
      .setDrawColor(186, 144, 52)
      .line(16, 27, 194, 27)
      .line(16, 279, 194, 279);
    doc.text(
      "FP Field Report   /   " +
        (technical ? "Lampiran teknis" : "Kunjungan BD"),
      16,
      285,
    );
    doc.text(i + " / " + n, 194, 285, { align: "right" });
  }
  return {
    bytes: new Uint8Array(doc.output("arraybuffer")),
    missing,
    pages: n,
  };
}

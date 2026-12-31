import React, { useState, useEffect, useMemo } from 'react';
import { adminAPI } from '../../utils/api';
import toast from 'react-hot-toast';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  FiDownload, FiFileText, FiRefreshCw, FiSearch, FiCpu,
  FiZap, FiClock, FiLayers, FiFilter
} from 'react-icons/fi';

const formatDateTime = (iso) => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
};

const formatNum = (val) => {
  if (val === null || val === undefined || val === '') return '-';
  const num = Number(val);
  return Number.isFinite(num) ? num.toLocaleString('id-ID') : '-';
};

const truncateText = (text, maxLen = 120) => {
  if (!text) return '-';
  const clean = String(text).replace(/\s+/g, ' ').trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}...` : clean;
};

const buildExportRows = (rows) =>
  rows.map((row, idx) => ({
    No: idx + 1,
    Mode: row.mode === 'n8n' ? 'n8n' : 'direct',
    Provider: row.provider || '-',
    Model: row.model || '-',
    'User / Perangkat': row.user_id || '-',
    'Jam Input': formatDateTime(row.input_at || row.created_at),
    'Jam Balasan AI': formatDateTime(row.response_at),
    'Waktu Respons (ms)': row.response_time_ms ?? '',
    'Input Token': row.input_tokens ?? '',
    'Output Token': row.output_tokens ?? '',
    'Total Token': row.total_tokens ?? '',
    'Pesan User': row.message || '',
    'Jawaban AI': row.response || ''
  }));

const buildSheetWithAutoWidth = (rows) => {
  const ws = XLSX.utils.json_to_sheet(rows);
  if (rows.length > 0) {
    const keys = Object.keys(rows[0]);
    ws['!cols'] = keys.map((key) => {
      const maxCellLen = rows.reduce((max, row) => {
        const val = row[key] === null || row[key] === undefined ? '' : String(row[key]);
        return Math.max(max, val.length);
      }, key.length);
      return { wch: Math.min(Math.max(maxCellLen + 3, 10), 55) };
    });
  }
  return ws;
};

const buildAoaSheetWithAutoWidth = (aoa) => {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (aoa.length > 0) {
    const maxCols = aoa.reduce((m, row) => Math.max(m, row.length), 0);
    ws['!cols'] = Array.from({ length: maxCols }, (_, colIdx) => {
      const maxLen = aoa.reduce((max, row) => {
        const val = row[colIdx] === null || row[colIdx] === undefined ? '' : String(row[colIdx]);
        return Math.max(max, val.length);
      }, 8);
      return { wch: Math.min(Math.max(maxLen + 3, 10), 55) };
    });
  }
  return ws;
};

const LogTableSection = ({ title, badgeClass, icon, rows }) => (
  <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
    <div className="px-5 py-3.5 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
      <div className="flex items-center gap-2.5">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold ${badgeClass}`}>
          {icon}
          {title}
        </span>
        <span className="text-xs text-gray-500 font-medium">{rows.length} percakapan</span>
      </div>
    </div>

    {rows.length === 0 ? (
      <div className="p-8 text-center text-sm text-gray-400">
        Belum ada data log untuk kelompok ini.
      </div>
    ) : (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-gray-50/80 text-gray-600 uppercase text-[11px] border-b border-gray-200">
            <tr>
              <th className="py-3 px-3 font-semibold">No</th>
              <th className="py-3 px-3 font-semibold">Jam Input</th>
              <th className="py-3 px-3 font-semibold">Jam Balasan</th>
              <th className="py-3 px-3 font-semibold">User / Perangkat</th>
              <th className="py-3 px-3 font-semibold">Pertanyaan</th>
              <th className="py-3 px-3 font-semibold">Jawaban AI</th>
              <th className="py-3 px-3 font-semibold text-right">Respon (ms)</th>
              <th className="py-3 px-3 font-semibold text-right">Input Tok</th>
              <th className="py-3 px-3 font-semibold text-right">Output Tok</th>
              <th className="py-3 px-3 font-semibold text-right">Total Tok</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row, idx) => (
              <tr key={row.id || idx} className="hover:bg-gray-50/80 transition-colors align-top">
                <td className="py-2.5 px-3 text-gray-500">{idx + 1}</td>
                <td className="py-2.5 px-3 whitespace-nowrap text-gray-600">
                  {formatDateTime(row.input_at || row.created_at)}
                </td>
                <td className="py-2.5 px-3 whitespace-nowrap text-gray-600">
                  {formatDateTime(row.response_at)}
                </td>
                <td className="py-2.5 px-3 text-gray-700 font-medium max-w-[140px] truncate" title={row.user_id || '-'}>
                  {row.user_id || '-'}
                </td>
                <td className="py-2.5 px-3 text-gray-800 max-w-[200px]" title={row.message}>
                  {truncateText(row.message, 90)}
                </td>
                <td className="py-2.5 px-3 text-gray-600 max-w-[240px]" title={row.response}>
                  {truncateText(row.response, 100)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-700 whitespace-nowrap">
                  {formatNum(row.response_time_ms)} ms
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-gray-700">
                  {formatNum(row.input_tokens)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-gray-700">
                  {formatNum(row.output_tokens)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono font-semibold text-gray-900">
                  {formatNum(row.total_tokens)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </div>
);

const ChatbotLogsTab = () => {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [modeFilter, setModeFilter] = useState('all'); // 'all' | 'direct' | 'n8n'
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const params = {};
      if (modeFilter !== 'all') params.mode = modeFilter;
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;

      const res = await adminAPI.getChatbotLogs(params);
      if (res.data?.success) {
        setLogs(res.data.data?.logs || []);
      }
    } catch (error) {
      console.error('Error fetching chatbot logs:', error);
      toast.error(error.response?.data?.message || 'Gagal memuat data log chatbot');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [modeFilter, startDate, endDate]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((row) =>
      String(row.message || '').toLowerCase().includes(q) ||
      String(row.response || '').toLowerCase().includes(q) ||
      String(row.user_id || '').toLowerCase().includes(q) ||
      String(row.model || '').toLowerCase().includes(q)
    );
  }, [logs, searchQuery]);

  const directLogs = useMemo(() => filteredLogs.filter((r) => r.mode === 'direct'), [filteredLogs]);
  const n8nLogs = useMemo(() => filteredLogs.filter((r) => r.mode === 'n8n'), [filteredLogs]);

  const calcStats = (rows) => {
    const count = rows.length;
    if (count === 0) {
      return { count: 0, avgMs: 0, minMs: 0, maxMs: 0, avgIn: 0, avgOut: 0, avgTot: 0, sumTot: 0 };
    }
    const times = rows.map(r => Number(r.response_time_ms)).filter(Number.isFinite);
    const ins = rows.map(r => r.input_tokens).filter(v => v !== null && v !== undefined).map(Number).filter(Number.isFinite);
    const outs = rows.map(r => r.output_tokens).filter(v => v !== null && v !== undefined).map(Number).filter(Number.isFinite);
    const tots = rows.map(r => r.total_tokens).filter(v => v !== null && v !== undefined).map(Number).filter(Number.isFinite);
    const avg = (arr) => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;
    return {
      count,
      avgMs: avg(times),
      minMs: times.length ? Math.min(...times) : 0,
      maxMs: times.length ? Math.max(...times) : 0,
      avgIn: avg(ins),
      avgOut: avg(outs),
      avgTot: avg(tots),
      sumTot: tots.reduce((a, b) => a + b, 0)
    };
  };

  const directStats = useMemo(() => calcStats(directLogs), [directLogs]);
  const n8nStats = useMemo(() => calcStats(n8nLogs), [n8nLogs]);

  const handleDownloadExcel = async () => {
    setExportingExcel(true);
    try {
      const res = await adminAPI.getChatbotLogs({ all: 'true' });
      const allLogs = res.data?.data?.logs || [];

      if (allLogs.length === 0) {
        toast.error('Tidak ada data di database untuk diunduh');
        return;
      }

      const allDirect = allLogs.filter((r) => r.mode === 'direct');
      const allN8n = allLogs.filter((r) => r.mode === 'n8n');
      const allOther = allLogs.filter((r) => r.mode !== 'direct' && r.mode !== 'n8n');
      const allDirectStats = calcStats(allDirect);
      const allN8nStats = calcStats(allN8n);

      const wb = XLSX.utils.book_new();
      const nowText = new Date().toLocaleString('id-ID');

      const logHeaders = [
        'No', 'Mode', 'Provider', 'Model', 'User / Perangkat',
        'Jam Input', 'Jam Balasan AI', 'Waktu Respons (ms)',
        'Input Token', 'Output Token', 'Total Token',
        'Pesan User', 'Jawaban AI'
      ];

      const toLogRowArray = (row, idx) => [
        idx + 1,
        row.mode === 'n8n' ? 'n8n' : 'direct',
        row.provider || '-',
        row.model || '-',
        row.user_id || '-',
        formatDateTime(row.input_at || row.created_at),
        formatDateTime(row.response_at),
        row.response_time_ms ?? '',
        row.input_tokens ?? '',
        row.output_tokens ?? '',
        row.total_tokens ?? '',
        row.message || '',
        row.response || ''
      ];

      // Sheet 1: Laporan Lengkap (format sama seperti PDF: Ringkasan + Kelompok Direct + Kelompok n8n)
      const fullReportAoa = [
        ['Laporan Pengujian Respons & Token Chatbot (Direct vs n8n)'],
        [`Dicetak: ${nowText} | Semua Data Database | Total Data: ${allLogs.length}`],
        [],
        ['RINGKASAN PERBANDINGAN'],
        [
          'Mode', 'Jumlah Data', 'Rata-rata Respon (ms)', 'Min Respon (ms)', 'Max Respon (ms)',
          'Rata-rata Input Token', 'Rata-rata Output Token', 'Rata-rata Total Token', 'Akumulasi Total Token'
        ],
        [
          'Direct AI', allDirectStats.count, allDirectStats.avgMs, allDirectStats.minMs, allDirectStats.maxMs,
          allDirectStats.avgIn, allDirectStats.avgOut, allDirectStats.avgTot, allDirectStats.sumTot
        ],
        [
          'n8n Workflow', allN8nStats.count, allN8nStats.avgMs, allN8nStats.minMs, allN8nStats.maxMs,
          allN8nStats.avgIn, allN8nStats.avgOut, allN8nStats.avgTot, allN8nStats.sumTot
        ],
        [],
        [`KELOMPOK 1: MODE DIRECT AI (${allDirect.length} data)`],
        logHeaders,
        ...allDirect.map((row, i) => toLogRowArray(row, i)),
        [],
        [`KELOMPOK 2: MODE N8N WORKFLOW (${allN8n.length} data)`],
        logHeaders,
        ...allN8n.map((row, i) => toLogRowArray(row, i))
      ];

      if (allOther.length > 0) {
        fullReportAoa.push(
          [],
          [`KELOMPOK 3: MODE LAINNYA (${allOther.length} data)`],
          logHeaders,
          ...allOther.map((row, i) => toLogRowArray(row, i))
        );
      }

      XLSX.utils.book_append_sheet(wb, buildAoaSheetWithAutoWidth(fullReportAoa), 'Laporan Lengkap');

      if (allDirect.length > 0) {
        XLSX.utils.book_append_sheet(wb, buildSheetWithAutoWidth(buildExportRows(allDirect)), 'Mode Direct');
      }

      if (allN8n.length > 0) {
        XLSX.utils.book_append_sheet(wb, buildSheetWithAutoWidth(buildExportRows(allN8n)), 'Mode n8n');
      }

      if (allOther.length > 0) {
        XLSX.utils.book_append_sheet(wb, buildSheetWithAutoWidth(buildExportRows(allOther)), 'Mode Lainnya');
      }

      const dateTag = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `laporan_chatbot_logs_${dateTag}.xlsx`);
      toast.success(`File Excel berhasil diunduh (${allLogs.length} data)`);
    } catch (error) {
      console.error('Error exporting Excel:', error);
      toast.error('Gagal mengunduh file Excel');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleDownloadPDF = async () => {
    setExportingPdf(true);
    try {
      const res = await adminAPI.getChatbotLogs({ all: 'true' });
      const allLogs = res.data?.data?.logs || [];

      if (allLogs.length === 0) {
        toast.error('Tidak ada data di database untuk diunduh');
        return;
      }

      const allDirect = allLogs.filter((r) => r.mode === 'direct');
      const allN8n = allLogs.filter((r) => r.mode === 'n8n');
      const allOther = allLogs.filter((r) => r.mode !== 'direct' && r.mode !== 'n8n');
      const allDirectStats = calcStats(allDirect);
      const allN8nStats = calcStats(allN8n);

      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const nowText = new Date().toLocaleString('id-ID');

      doc.setFontSize(14);
      doc.text('Laporan Pengujian Respons & Token Chatbot (Direct vs n8n)', 14, 15);
      doc.setFontSize(9);
      doc.setTextColor(100);
      doc.text(`Dicetak: ${nowText} | Semua Data Database | Total Data: ${allLogs.length}`, 14, 21);

      // Tabel Ringkasan Perbandingan
      autoTable(doc, {
        startY: 26,
        head: [[
          'Mode', 'Jumlah', 'Rata-rata Respon', 'Min (ms)', 'Max (ms)',
          'Avg Input Token', 'Avg Output Token', 'Avg Total Token', 'Total Token'
        ]],
        body: [
          [
            'Direct AI',
            allDirectStats.count,
            `${formatNum(allDirectStats.avgMs)} ms`,
            formatNum(allDirectStats.minMs),
            formatNum(allDirectStats.maxMs),
            formatNum(allDirectStats.avgIn),
            formatNum(allDirectStats.avgOut),
            formatNum(allDirectStats.avgTot),
            formatNum(allDirectStats.sumTot)
          ],
          [
            'n8n Workflow',
            allN8nStats.count,
            `${formatNum(allN8nStats.avgMs)} ms`,
            formatNum(allN8nStats.minMs),
            formatNum(allN8nStats.maxMs),
            formatNum(allN8nStats.avgIn),
            formatNum(allN8nStats.avgOut),
            formatNum(allN8nStats.avgTot),
            formatNum(allN8nStats.sumTot)
          ]
        ],
        theme: 'grid',
        headStyles: { fillColor: [6, 95, 70], fontSize: 8 },
        styles: { fontSize: 8, cellPadding: 2 }
      });

      const addGroupSection = (label, rows, headerColor) => {
        if (rows.length === 0) return;
        const startY = (doc.lastAutoTable?.finalY || 50) + 8;
        doc.setFontSize(11);
        doc.setTextColor(20);
        doc.text(`${label} (${rows.length} data)`, 14, startY);

        autoTable(doc, {
          startY: startY + 3,
          head: [[
            'No', 'Jam Input', 'Jam Balasan', 'User / Perangkat',
            'Pertanyaan', 'Jawaban AI', 'Respon (ms)', 'In Tok', 'Out Tok', 'Tot Tok'
          ]],
          body: rows.map((row, i) => [
            i + 1,
            formatDateTime(row.input_at || row.created_at),
            formatDateTime(row.response_at),
            row.user_id || '-',
            truncateText(row.message, 60),
            truncateText(row.response, 80),
            formatNum(row.response_time_ms),
            formatNum(row.input_tokens),
            formatNum(row.output_tokens),
            formatNum(row.total_tokens)
          ]),
          theme: 'striped',
          headStyles: { fillColor: headerColor, fontSize: 7.5 },
          styles: { fontSize: 7, cellPadding: 1.8, overflow: 'linebreak' },
          columnStyles: {
            0: { cellWidth: 8 },
            1: { cellWidth: 28 },
            2: { cellWidth: 28 },
            3: { cellWidth: 28 },
            4: { cellWidth: 45 },
            5: { cellWidth: 65 },
            6: { cellWidth: 18, halign: 'right' },
            7: { cellWidth: 15, halign: 'right' },
            8: { cellWidth: 15, halign: 'right' },
            9: { cellWidth: 15, halign: 'right' }
          }
        });
      };

      addGroupSection('Kelompok 1: Mode Direct AI', allDirect, [37, 99, 235]);
      addGroupSection('Kelompok 2: Mode n8n Workflow', allN8n, [124, 58, 237]);
      if (allOther.length > 0) {
        addGroupSection('Kelompok 3: Mode Lainnya', allOther, [75, 85, 99]);
      }

      const pageCount = doc.internal.getNumberOfPages();
      for (let i = 1; i <= pageCount; i += 1) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(130);
        doc.text(`Halaman ${i} dari ${pageCount}`, doc.internal.pageSize.getWidth() - 32, doc.internal.pageSize.getHeight() - 8);
      }

      const dateTag = new Date().toISOString().slice(0, 10);
      doc.save(`laporan_chatbot_logs_${dateTag}.pdf`);
      toast.success(`File PDF berhasil diunduh (${allLogs.length} data)`);
    } catch (error) {
      console.error('Error exporting PDF:', error);
      toast.error('Gagal mengunduh file PDF');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Tombol Export */}
      <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <FiLayers className="text-emerald-700" />
            Log Respons & Token Chatbot
          </h2>
          <p className="text-xs text-gray-500 mt-1">
            Data otomatis dari tabel <code className="bg-gray-100 px-1.5 py-0.5 rounded">chatbot_logs</code>, dikelompokkan berdasarkan Mode Direct AI dan Mode n8n.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={fetchLogs}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-300 text-gray-700 text-xs font-semibold hover:bg-gray-50 transition-colors"
          >
            <FiRefreshCw className={loading ? 'animate-spin' : ''} />
            Muat Ulang
          </button>
          <button
            onClick={handleDownloadExcel}
            disabled={exportingExcel}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold shadow-sm transition-colors"
          >
            <FiDownload className={exportingExcel ? 'animate-bounce' : ''} />
            {exportingExcel ? 'Menyiapkan Excel...' : 'Download Excel (.xlsx)'}
          </button>
          <button
            onClick={handleDownloadPDF}
            disabled={exportingPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold shadow-sm transition-colors"
          >
            <FiFileText className={exportingPdf ? 'animate-bounce' : ''} />
            {exportingPdf ? 'Menyiapkan PDF...' : 'Download PDF (.pdf)'}
          </button>
        </div>
      </div>

      {/* Ringkasan Perbandingan Mode Direct vs n8n */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-blue-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-bold">
              <FiCpu /> Mode Direct AI
            </span>
            <span className="text-xs font-semibold text-gray-500">{directStats.count} percakapan</span>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="bg-gray-50 rounded-xl p-2.5">
              <p className="text-[11px] text-gray-500 flex items-center justify-center gap-1"><FiClock /> Rata-rata</p>
              <p className="text-base font-bold text-gray-900 mt-0.5">{formatNum(directStats.avgMs)} ms</p>
              <p className="text-[10px] text-gray-400">Min {formatNum(directStats.minMs)} / Max {formatNum(directStats.maxMs)}</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-2.5">
              <p className="text-[11px] text-gray-500">Avg Input / Output</p>
              <p className="text-base font-bold text-gray-900 mt-0.5">
                {formatNum(directStats.avgIn)} / {formatNum(directStats.avgOut)}
              </p>
              <p className="text-[10px] text-gray-400">token per pesan</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-2.5">
              <p className="text-[11px] text-gray-500">Total Token</p>
              <p className="text-base font-bold text-blue-700 mt-0.5">{formatNum(directStats.sumTot)}</p>
              <p className="text-[10px] text-gray-400">Avg {formatNum(directStats.avgTot)}/pesan</p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-purple-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 text-xs font-bold">
              <FiZap /> Mode n8n Workflow
            </span>
            <span className="text-xs font-semibold text-gray-500">{n8nStats.count} percakapan</span>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="bg-gray-50 rounded-xl p-2.5">
              <p className="text-[11px] text-gray-500 flex items-center justify-center gap-1"><FiClock /> Rata-rata</p>
              <p className="text-base font-bold text-gray-900 mt-0.5">{formatNum(n8nStats.avgMs)} ms</p>
              <p className="text-[10px] text-gray-400">Min {formatNum(n8nStats.minMs)} / Max {formatNum(n8nStats.maxMs)}</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-2.5">
              <p className="text-[11px] text-gray-500">Avg Input / Output</p>
              <p className="text-base font-bold text-gray-900 mt-0.5">
                {formatNum(n8nStats.avgIn)} / {formatNum(n8nStats.avgOut)}
              </p>
              <p className="text-[10px] text-gray-400">token per pesan</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-2.5">
              <p className="text-[11px] text-gray-500">Total Token</p>
              <p className="text-base font-bold text-purple-700 mt-0.5">{formatNum(n8nStats.sumTot)}</p>
              <p className="text-[10px] text-gray-400">Avg {formatNum(n8nStats.avgTot)}/pesan</p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-600 mr-1">
          <FiFilter /> Filter:
        </div>
        <select
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-gray-300 text-xs bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
        >
          <option value="all">Semua Mode (Dikelompokkan)</option>
          <option value="direct">Hanya Mode Direct AI</option>
          <option value="n8n">Hanya Mode n8n</option>
        </select>

        <div className="flex items-center gap-1.5 text-xs text-gray-600">
          <span>Dari:</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-gray-300 text-xs"
          />
        </div>

        <div className="flex items-center gap-1.5 text-xs text-gray-600">
          <span>Sampai:</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-gray-300 text-xs"
          />
        </div>

        <div className="relative flex-1 min-w-[200px]">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari pertanyaan, jawaban, atau perangkat..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-gray-300 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Tabel Data Dikelompokkan Rapi */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center text-sm text-gray-500">
          Memuat data log chatbot...
        </div>
      ) : (
        <div className="space-y-6">
          {(modeFilter === 'all' || modeFilter === 'direct') && (
            <LogTableSection
              title="Mode Direct AI"
              badgeClass="bg-blue-50 text-blue-700"
              icon={<FiCpu />}
              rows={directLogs}
            />
          )}
          {(modeFilter === 'all' || modeFilter === 'n8n') && (
            <LogTableSection
              title="Mode n8n Workflow"
              badgeClass="bg-purple-50 text-purple-700"
              icon={<FiZap />}
              rows={n8nLogs}
            />
          )}
        </div>
      )}
    </div>
  );
};

export default ChatbotLogsTab;

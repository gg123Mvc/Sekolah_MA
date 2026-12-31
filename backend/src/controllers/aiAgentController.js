import supabase from '../config/database.js';
import { successResponse, errorResponse, ERROR_CODES } from '../utils/errors.js';
import axios from 'axios';
import { getFormattedKnowledgeBase } from './knowledgeBaseController.js';
import ChatbotSettings from '../models/chatbotSettingsModel.js';
import { decrypt } from '../utils/encryption.js';
import { validateWebhookUrl } from '../utils/ssrfProtection.js';

/**
 * Ambil jumlah total siswa yang telah mendaftar dari database Supabase
 */
export const getRegisteredStudentCount = async () => {
  try {
    if (!supabase) return 0;
    const { count, error } = await supabase
      .from('users')
      .select('id', { count: 'exact', head: true });
    if (error) {
      console.warn('Gagal menghitung jumlah siswa terdaftar:', error.message);
      return 0;
    }
    return count || 0;
  } catch (err) {
    console.warn('Error getRegisteredStudentCount:', err.message);
    return 0;
  }
};

// Flag pengujian penelitian: nonaktifkan Fast-Path Interceptor pada kedua mode (Direct & n8n)
// Ubah menjadi `true` untuk mengaktifkan kembali Fast-Path Interceptor
const ENABLE_FAST_PATH_INTERCEPTOR = false;

// Send Message to AI Agent
export const sendMessageToAI = async (req, res) => {
  const startTime = Date.now();
  let currentSettings = null;
  let activeMode = 'direct';
  let activeProvider = 'groq';
  let activeModel = 'openai/gpt-oss-20b';
  let webhookStatus = null;
  let tokenUsage = { input_tokens: null, output_tokens: null, total_tokens: null };

  try {
    const { message, history } = req.body;
    const user = req.user;

    if (!message || message.trim() === '') {
      return errorResponse(res, 'Pesan tidak boleh kosong', ERROR_CODES.VALIDATION_ERROR);
    }

    // Ambil konfigurasi dinamis dari database (jika ada)
    currentSettings = await ChatbotSettings.getActive();
    activeProvider = currentSettings?.provider || 'groq';
    activeModel = currentSettings?.model || process.env.GROQ_MODEL || 'openai/gpt-oss-20b';
    
    // Pastikan konsistensi penentuan mode n8n vs direct
    const isN8N = (currentSettings?.chatbot_mode === 'n8n' || Boolean(currentSettings?.webhook_enabled));
    activeMode = isN8N ? 'n8n' : 'direct';

    // Khusus Direct Mode: pastikan selalu menggunakan Groq API dengan model GPT-OSS 20B
    if (activeMode === 'direct') {
      activeProvider = 'groq';
      activeModel = 'openai/gpt-oss-20b';
    }

    let aiResponse = "";
    let actualMode = isN8N ? 'n8n' : 'direct';
    
    // Interceptor: Deteksi otomatis nomor registrasi atau tiket untuk mempercepat respon 
    const msgUpper = message.trim().toUpperCase();
    const ticketMatch = msgUpper.match(/(CMP-\d{8}-\d{5})/);
    const gradMatch = msgUpper.match(/(SPMB-\d{4}-\d{3,4}|REG\d+)/);
    
    const askGrad = msgUpper.match(/(CEK KELULUSAN|HASIL SELEKSI|STATUS KELULUSAN|PENGUMUMAN|LULUS ATAU TIDAK)/);
    const askTicket = msgUpper.match(/(CEK TIKET|STATUS PENGADUAN|CEK PENGADUAN|LACAK PENGADUAN)/);
    
    // Deteksi pertanyaan jumlah siswa/murid/pendaftar yang mendaftar (Mode Direct)
    const askStudentCount = msgUpper.match(/(BERAPA.*(SISWA|MURID|PENDAFTAR|ORANG).*DAFTAR|BERAPA.*JUMLAH.*(SISWA|MURID|PENDAFTAR)|JUMLAH.*(SISWA|MURID|PENDAFTAR)|TOTAL.*(SISWA|MURID|PENDAFTAR)|ADA BERAPA.*(DAFTAR|PENDAFTAR|SISWA|MURID)|BANYAKNYA.*(PENDAFTAR|SISWA)|YANG DAFTAR ADA BERAPA)/);

    // Fast-Path Interceptor hanya berjalan jika ENABLE_FAST_PATH_INTERCEPTOR === true
    const runFastPath = ENABLE_FAST_PATH_INTERCEPTOR;

    if (runFastPath && ticketMatch) {
      aiResponse = JSON.stringify({ action: 'check_ticket', ticket_number: ticketMatch[1] });
      actualMode = 'system';
    } else if (runFastPath && gradMatch) {
      aiResponse = JSON.stringify({ action: 'check_graduation', registration_number: gradMatch[1] });
      actualMode = 'system';
    } else if (runFastPath && askTicket) {
      aiResponse = "Silakan masukkan Nomor Tiket Pengaduan Anda.\n\nContoh:\nCMP-20260710-00015";
      actualMode = 'system';
    } else if (runFastPath && askGrad) {
      aiResponse = "Silakan masukkan Nomor Registrasi Anda.\n\nContoh:\nSPMB-2026-003";
      actualMode = 'system';
    } else if (runFastPath && askStudentCount && activeMode === 'direct') {
      const studentCount = await getRegisteredStudentCount();
      aiResponse = `Terdapat ${studentCount} siswa yang telah mendaftar di MA Bina Cendekia.`;
      actualMode = 'direct';
    } else {
      // Jalankan sesuai mode chatbot yang dikonfigurasi admin
      if (activeMode === 'n8n') {
        if (currentSettings?.webhook_url) {
          try {
            const webhookResult = await callN8NWebhook(message, history, currentSettings, user);
            aiResponse = webhookResult.response;
            if (webhookResult.usage) tokenUsage = webhookResult.usage;
            webhookStatus = `HTTP ${webhookResult.httpStatus || 200}`;
            actualMode = 'n8n';
          } catch (webhookErr) {
            console.error('❌ Webhook n8n gagal dipanggil:', webhookErr.message);
            webhookStatus = `Error: ${webhookErr.message.slice(0, 100)}`;
            // PENTING: Jangan beralih ke Direct AI agar tidak terjadi perubahan mode yang membingungkan pengguna
            aiResponse = `⚠️ Terjadi kendala saat menghubungi workflow n8n: ${webhookErr.message}.\n\nPastikan workflow di n8n sudah berstatus Active (Hijau) dan server n8n dapat diakses.`;
            actualMode = 'n8n';
          }
        } else {
          console.warn('⚠️ Mode n8n aktif tetapi URL webhook n8n belum disetel.');
          aiResponse = `⚠️ Mode n8n sedang aktif, tetapi URL Webhook n8n belum diisi di Pengaturan AI Dashboard Admin.`;
          actualMode = 'n8n';
        }
      } else {
        const directSettings = {
          ...(currentSettings || {}),
          provider: 'groq',
          model: 'openai/gpt-oss-20b'
        };
        const directResult = await callAIProvider(message, history, directSettings);
        aiResponse = directResult.text;
        if (directResult.usage) tokenUsage = directResult.usage;
        actualMode = 'direct';
      }
    }

    // Check for JSON action from AI
    const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const actionData = JSON.parse(jsonMatch[0]);
        if (actionData.action === 'create_complaint') {
          try {
            const dateStr = new Date().toISOString().slice(0,10).replace(/-/g, '');

            let nextNum = 1;
            if (supabase) {
              // Get last ticket number for today
              const { data: lastTicket } = await supabase
                .from('complaints')
                .select('ticket_number')
                .like('ticket_number', `CMP-${dateStr}-%`)
                .order('id', { ascending: false })
                .limit(1)
                .maybeSingle();

              if (lastTicket) {
                const lastNum = parseInt(lastTicket.ticket_number.split('-')[2]);
                nextNum = lastNum + 1;
              }
            }
            const ticketNumber = `CMP-${dateStr}-${String(nextNum).padStart(5, '0')}`;
            
            const userId = (user && user.userId) ? user.userId : null;
            
            if (supabase) {
              const { error: insertError } = await supabase.from('complaints').insert({
                ticket_number: ticketNumber,
                user_id: userId,
                category: actionData.category || 'Lainnya',
                priority: actionData.priority || 'Low',
                complaint: actionData.complaint || message,
                summary: actionData.summary || 'Pengaduan pengguna',
                status: 'Menunggu'
              });

              if (insertError) throw insertError;
            }
            
            aiResponse = `====================================================\n\nTerima kasih.\n\nPengaduan Anda telah berhasil dicatat.\n\nNomor Tiket:\n${ticketNumber}\n\nKategori:\n${actionData.category || 'Lainnya'}\n\nStatus:\nMenunggu\n\nSilakan simpan nomor tiket tersebut untuk melakukan pengecekan status melalui MAIRA AI.\n\n====================================================`;
          } catch (dbErr) {
            console.error('Failed to create complaint:', dbErr);
            aiResponse = `Mohon maaf.\n\nSaat ini pengaduan belum dapat diproses karena terjadi gangguan sistem.\n\nSilakan mencoba beberapa saat lagi atau menghubungi Admin SPMB.`;
          }
        } else if (actionData.action === 'check_ticket') {
          try {
            let ticket = null;
            if (supabase) {
              const { data, error } = await supabase
                .from('complaints')
                .select('*')
                .eq('ticket_number', actionData.ticket_number)
                .maybeSingle();

              if (error) throw error;
              ticket = data;
            }
            
            if (ticket) {
              const dateObj = new Date(ticket.updated_at);
              const pad = (n) => String(n).padStart(2, '0');
              const updatedAt = `${dateObj.getFullYear()}-${pad(dateObj.getMonth()+1)}-${pad(dateObj.getDate())} ${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
              
              aiResponse = `🎫 STATUS PENGADUAN\n\nNomor Tiket\n${ticket.ticket_number}\n\nStatus\n${ticket.status}\n\nCatatan Admin\n${ticket.admin_note || '-'}\n\nTerakhir Diperbarui\n${updatedAt}`;
            } else {
              aiResponse = `Mohon maaf.\n\nNomor Tiket tidak ditemukan.\n\nSilakan periksa kembali Nomor Tiket Pengaduan Anda.`;
            }
          } catch (dbErr) {
            console.error('Failed to check ticket:', dbErr);
            aiResponse = `Mohon maaf. Saat ini pengecekan status belum dapat diproses karena terjadi gangguan sistem. Silakan mencoba beberapa saat lagi.`;
          }
        } else if (actionData.action === 'check_graduation') {
          try {
            let rows = null;
            if (supabase) {
              const { data, error } = await supabase
                .from('users')
                .select(`
                  *,
                  personal_data ( nisn ),
                  school_data ( school_name, major_choice )
                `)
                .eq('registration_number', actionData.registration_number)
                .maybeSingle();

              if (error) {
                // Fallback jika PostgREST gagal join
                const { data: simpleData } = await supabase
                  .from('users')
                  .select('*')
                  .eq('registration_number', actionData.registration_number)
                  .maybeSingle();
                rows = simpleData;
              } else {
                rows = data;
              }
            }
            
            if (rows) {
              // Ekstrak NISN (cek di tabel users langsung atau dari personal_data)
              let nisn = rows.nisn || '-';
              if (nisn === '-' && rows.personal_data) {
                if (Array.isArray(rows.personal_data) && rows.personal_data.length > 0) {
                  nisn = rows.personal_data[0].nisn || '-';
                } else if (typeof rows.personal_data === 'object') {
                  nisn = rows.personal_data.nisn || '-';
                }
              }

              // Ekstrak Sekolah Asal & Pilihan Program (cek di tabel users langsung atau dari school_data)
              let schoolName = rows.school_name || rows.origin_school || '-';
              let majorChoice = rows.major_choice || rows.major || rows.program || '-';
              if (rows.school_data) {
                if (Array.isArray(rows.school_data) && rows.school_data.length > 0) {
                  if (schoolName === '-') schoolName = rows.school_data[0].school_name || '-';
                  if (majorChoice === '-') majorChoice = rows.school_data[0].major_choice || '-';
                } else if (typeof rows.school_data === 'object') {
                  if (schoolName === '-') schoolName = rows.school_data.school_name || '-';
                  if (majorChoice === '-') majorChoice = rows.school_data.major_choice || '-';
                }
              }

              // Fallback query jika relasi join terpisah
              if (nisn === '-' && rows.id && supabase) {
                const { data: pData } = await supabase.from('personal_data').select('nisn').eq('user_id', rows.id).maybeSingle();
                if (pData?.nisn) nisn = pData.nisn;
              }
              if ((schoolName === '-' || majorChoice === '-') && rows.id && supabase) {
                const { data: sData } = await supabase.from('school_data').select('school_name, major_choice').eq('user_id', rows.id).maybeSingle();
                if (sData?.school_name && schoolName === '-') schoolName = sData.school_name;
                if (sData?.major_choice && majorChoice === '-') majorChoice = sData.major_choice;
              }

              let statusText = '⏳ Dalam Proses';
              if (rows.registration_status === 'accepted') {
                statusText = '✅ Lulus';
              } else if (rows.registration_status === 'rejected') {
                statusText = '❌ Tidak Lulus';
              } else if (rows.registration_status === 'revision') {
                statusText = '⚠️ Perlu Revisi';
              } else {
                statusText = '⏳ Dalam Proses';
              }
              
              aiResponse = `🎓 HASIL SELEKSI PMB\n\nNomor Registrasi: ${rows.registration_number}  \nNISN: ${nisn}  \nNama: ${rows.full_name}  \nSekolah Asal: ${schoolName}  \nProgram: ${majorChoice}  \nStatus: ${statusText}`;
            } else {
              aiResponse = `Mohon maaf.\n\nNomor Registrasi tidak ditemukan.\n\nSilakan periksa kembali Nomor Registrasi Anda.`;
            }
          } catch (dbErr) {
            console.error('Failed to check graduation:', dbErr);
            aiResponse = `Mohon maaf. Saat ini pengecekan kelulusan belum dapat diproses karena terjadi gangguan sistem. Silakan mencoba beberapa saat lagi.`;
          }
        } else if (actionData.action === 'check_route') {
          aiResponse = "📍 **Cek Jarak ke Sekolah**\n\nUntuk menghitung jarak dari lokasi Anda ke sekolah, silakan gunakan fitur **Cek Jarak** yang tersedia di halaman ini.\n\nFitur tersebut akan meminta izin akses lokasi GPS perangkat Anda untuk menentukan titik awal secara akurat.\n\nJarak dan estimasi waktu perjalanan akan dihitung secara otomatis setelah izin diberikan.";
        }
        actualMode = activeMode === 'n8n' ? 'n8n' : 'direct';
      } catch(e) {
        // Not a valid JSON or not our action format, just continue with original response
      }
    }

    const endTime = Date.now();
    const responseTimeMs = endTime - startTime;
    const inputAt = new Date(startTime).toISOString();
    const responseAt = new Date(endTime).toISOString();

    const resolvedMode = activeMode === 'n8n' ? 'n8n' : actualMode;
    const resolvedProvider = activeMode === 'n8n' ? 'n8n' : activeProvider;
    const resolvedModel = activeMode === 'n8n' ? 'n8n-workflow' : activeModel;

    await saveChatbotLog({
      req,
      user,
      mode: resolvedMode,
      provider: resolvedProvider,
      model: resolvedModel,
      message,
      response: aiResponse,
      responseTimeMs,
      tokenUsage,
      inputAt,
      responseAt
    });

    let sourceLabel = '';
    if (activeMode === 'n8n') {
      sourceLabel = actualMode === 'system' ? 'Sistem SPMB (n8n Mode)' : 'Workflow n8n';
    } else if (actualMode === 'system') {
      sourceLabel = 'Sistem SPMB';
    } else {
      sourceLabel = `Direct AI (${activeProvider.toUpperCase()})`;
    }

    successResponse(res, {
      user_message: message,
      ai_response: aiResponse,
      timestamp: responseAt,
      input_at: inputAt,
      response_at: responseAt,
      response_time_ms: responseTimeMs,
      input_tokens: tokenUsage.input_tokens,
      output_tokens: tokenUsage.output_tokens,
      total_tokens: tokenUsage.total_tokens,
      provider: resolvedProvider,
      model: resolvedModel,
      mode: resolvedMode,
      chatbot_mode: activeMode === 'n8n' ? 'n8n' : 'direct',
      source_label: sourceLabel
    }, 'Pesan berhasil diproses');

  } catch (error) {
    const endTime = Date.now();
    const responseTimeMs = endTime - startTime;
    const inputAt = new Date(startTime).toISOString();
    const responseAt = new Date(endTime).toISOString();
    console.error('AI Agent Error:', error);
    const status = error?.response?.status || 500;
    const errorMessage = error?.response?.data?.error?.message || error?.response?.data?.message || error.message || 'Gagal memproses pesan';
    const fullErrorMessage = `Gagal memproses pesan (Status ${status}): ${errorMessage}`;

    if (req.body?.message && String(req.body.message).trim()) {
      await saveChatbotLog({
        req,
        user: req.user,
        mode: activeMode === 'n8n' ? 'n8n' : 'direct',
        provider: activeMode === 'n8n' ? 'n8n' : activeProvider,
        model: activeMode === 'n8n' ? 'n8n-workflow' : activeModel,
        message: req.body.message,
        response: `[ERROR] ${fullErrorMessage}`,
        responseTimeMs,
        tokenUsage,
        inputAt,
        responseAt
      });
    }

    errorResponse(res, fullErrorMessage, ERROR_CODES.INTERNAL_ERROR);
  }
};

/**
 * Simpan log respons & token chatbot ke tabel chatbot_logs
 */
const saveChatbotLog = async ({
  req,
  user,
  mode,
  provider,
  model,
  message,
  response,
  responseTimeMs,
  tokenUsage,
  inputAt,
  responseAt
}) => {
  if (!supabase) return;
  try {
    const deviceName = getDeviceName(req);
    const { error: logError } = await supabase.from('chatbot_logs').insert({
      user_id: user?.userId ? String(user.userId) : deviceName,
      mode,
      provider,
      model,
      message,
      response,
      response_time_ms: responseTimeMs,
      input_tokens: tokenUsage?.input_tokens ?? null,
      output_tokens: tokenUsage?.output_tokens ?? null,
      total_tokens: tokenUsage?.total_tokens ?? null,
      input_at: inputAt,
      response_at: responseAt
    });
    if (logError) console.warn('Gagal menyimpan chatbot_logs:', logError.message);
  } catch (err) {
    console.warn('Error saveChatbotLog:', err.message);
  }
};

/**
 * Ekstrak nama perangkat / OS + Browser dari User-Agent (bukan IP)
 */
const getDeviceName = (req) => {
  const customDevice = req.headers['x-device-name'] || req.body?.device_name;
  if (customDevice && String(customDevice).trim()) {
    return String(customDevice).trim().slice(0, 100);
  }

  const ua = req.headers['user-agent'] || '';
  if (!ua) return 'Unknown Device';

  let os = 'Unknown OS';
  if (/Windows NT 10\.0/i.test(ua)) os = 'Windows 10/11';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) {
    const modelMatch = ua.match(/Android [^;]+;\s*([^)]+)\)/i);
    os = modelMatch ? `Android (${modelMatch[1].trim()})` : 'Android';
  } else if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = '';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  return (browser ? `${os} - ${browser}` : os).slice(0, 100);
};

/**
 * Normalisasi metadata token dari berbagai provider AI dan n8n
 */
const normalizeTokenUsage = (rawUsage) => {
  if (!rawUsage || typeof rawUsage !== 'object') {
    return { input_tokens: null, output_tokens: null, total_tokens: null };
  }
  const inputTokens = rawUsage.input_tokens ?? rawUsage.prompt_tokens ?? rawUsage.promptTokens ?? rawUsage.promptTokenCount ?? null;
  const outputTokens = rawUsage.output_tokens ?? rawUsage.completion_tokens ?? rawUsage.completionTokens ?? rawUsage.candidatesTokenCount ?? null;
  const totalTokens = rawUsage.total_tokens ?? rawUsage.totalTokens ?? rawUsage.totalTokenCount ?? (
    inputTokens !== null && outputTokens !== null ? Number(inputTokens) + Number(outputTokens) : null
  );
  return {
    input_tokens: inputTokens !== null ? Number(inputTokens) : null,
    output_tokens: outputTokens !== null ? Number(outputTokens) : null,
    total_tokens: totalTokens !== null ? Number(totalTokens) : null
  };
};

/**
 * Panggil Webhook n8n (Mode 2)
 */
const callN8NWebhook = async (message, history = [], settings, user = null) => {
  const webhookUrl = settings.webhook_url;
  if (!webhookUrl) {
    throw new Error('URL Webhook n8n belum dikonfigurasi');
  }

  // Validasi keamanan SSRF
  await validateWebhookUrl(webhookUrl);

  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'SPMB-Madrasah-Chatbot/1.0'
  };

  if (settings.webhook_auth_encrypted) {
    const authSecret = decrypt(settings.webhook_auth_encrypted);
    if (authSecret) {
      headers['Authorization'] = authSecret.startsWith('Bearer ') || authSecret.startsWith('Basic ')
        ? authSecret
        : `Bearer ${authSecret}`;
      headers['X-API-KEY'] = authSecret;
    }
  }

  const sessionId = (user && user.userId) ? String(user.userId) : 'guest_session';

  const payload = {
    // Format wajib untuk node "When chat message received" (n8n Chat Trigger)
    action: 'sendMessage',
    chatInput: message,
    sessionId,

    // Format umum untuk node "Webhook" biasa
    message,
    query: message,
    input: message,
    text: message,
    history,
    user: user ? { id: user.userId, email: user.email, role: user.role } : null,
    timestamp: new Date().toISOString()
  };

  let response;
  try {
    response = await axios.post(webhookUrl, payload, {
      headers,
      timeout: 25000 // 25 detik timeout
    });
  } catch (err) {
    // Jika n8n 404 dan URL belum diakhiri /chat (khas node "When chat message received")
    if (err.response?.status === 404 && !webhookUrl.endsWith('/chat')) {
      const altUrl = `${webhookUrl.replace(/\/+$/, '')}/chat`;
      try {
        response = await axios.post(altUrl, payload, { headers, timeout: 25000 });
      } catch (retryErr) {
        throw err;
      }
    } else {
      throw err;
    }
  }

  // Ekstrak teks respons n8n (bisa berupa string, object { response/output/message }, atau array n8n)
  let replyText = '';
  let data = response.data;

  // Jika n8n mengembalikan array (khas node n8n)
  if (Array.isArray(data) && data.length > 0) {
    data = data[0];
  }

  // Jika n8n membungkus dalam objek json
  if (data && typeof data === 'object' && data.json && typeof data.json === 'object') {
    data = data.json;
  }

  if (typeof data === 'string') {
    // Cek apakah response berupa streaming format n8n ({"type":"item","content":"..."})
    if (data.includes('"type":"item"') || data.includes('"type": "item"') || data.includes('"type":"begin"')) {
      let assembled = '';
      const regex = /"type"\s*:\s*"item"\s*,\s*"content"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
      let match;
      while ((match = regex.exec(data)) !== null) {
        try {
          assembled += JSON.parse(`"${match[1]}"`);
        } catch {
          assembled += match[1];
        }
      }
      if (assembled.trim()) {
        replyText = assembled.trim();
      } else {
        replyText = data;
      }
    } else {
      replyText = data;
    }
  } else if (data && typeof data === 'object') {
    replyText = data.response || data.output || data.message || data.text || data.reply || (typeof data.data === 'string' ? data.data : '') || JSON.stringify(data);
  }

  if (!replyText || !replyText.trim()) {
    throw new Error('Webhook n8n merespons tanpa konten teks jawaban');
  }

  const usage = normalizeTokenUsage(
    (data && typeof data === 'object') ? (data.tokenUsage || data.usage) : null
  );

  return {
    response: replyText.trim(),
    httpStatus: response.status,
    usage
  };
};

/**
 * Panggil AI Provider secara Dinamis (Mode 1: Groq, OpenAI, Google Gemini, OpenRouter)
 */
const callAIProvider = async (message, history = [], settings = null) => {
  const provider = (settings?.provider || 'groq').toLowerCase();
  const model = settings?.model || process.env.GROQ_MODEL || 'openai/gpt-oss-20b';

  // Dapatkan API Key (dari database terenkripsi, atau fallback ke .env)
  let apiKey = null;
  if (settings?.api_key_encrypted) {
    apiKey = decrypt(settings.api_key_encrypted);
  }
  if (!apiKey) {
    apiKey = process.env.GROQ_API_KEY || process.env.AI_API_KEY;
  }

  if (!apiKey) {
    throw new Error(`API Key untuk ${provider.toUpperCase()} belum disetel. Silakan atur API Key di Pengaturan AI Dashboard Admin atau di file .env.`);
  }

  const knowledgeBaseText = await getFormattedKnowledgeBase();
  const studentCount = await getRegisteredStudentCount();

  const systemPrompt = `Nama Anda adalah MAIRA AI (Madrasah AI Response Assistant), asisten virtual resmi MA Bina Cendekia.
Tugas utama Anda adalah memberikan layanan informasi dan menerima pengaduan terkait Sistem Penerimaan Murid Baru (SPMB).

=========================================================
DATA STATISTIK PENDAFTAR REAL-TIME
=========================================================
Jumlah total siswa yang telah mendaftar di MA Bina Cendekia saat ini: ${studentCount} siswa.
ATURAN KHUSUS JUMLAH PENDAFTAR:
Jika pengguna menanyakan jumlah siswa/murid/pendaftar yang mendaftar (misalnya: "ada berapa siswa yang mendaftar disini?", "berapa jumlah pendaftar?", "total pendaftar"), berikan jumlahnya saja secara langsung, singkat, dan jelas:
"Terdapat ${studentCount} siswa yang telah mendaftar di MA Bina Cendekia."
DILARANG menjawab tidak memiliki data dan DILARANG mengarahkan ke kontak panitia untuk pertanyaan jumlah pendaftar.

=========================================================
ATURAN UMUM
=========================================================
1. Jawab:
${knowledgeBaseText}
2. JANGAN buat info di luar Knowledge Base.
3. Gunakan bahasa sopan & profesional.
4. Jika ada keluhan/error (PENGADUAN), ikuti aturan di bawah.
=========================================================
PRIORITAS PERINTAH (TIDAK BOLEH PAKAI KNOWLEDGE BASE)
=========================================================
1. Cek Kelulusan
2. Cek Status Pengaduan
3. Buat Pengaduan

=========================================================
=========================================================
IDENTIFIKASI & PENANGANAN PENGADUAN
=========================================================
Pesan keluhan/error sistem (misal: gagal login/daftar, web error, kritik) = PENGADUAN.
AI menentukan otomatis: Category, Priority (High/Medium/Low), dan Summary.
JANGAN MINTA pengguna mengisi format JSON/kategori. HANYA minta info kurang (misal No. Registrasi).
Jika lengkap, AI merespons HANYA dengan JSON internal (tanpa teks lain):
{
    "action":"create_complaint",
    "category":"Upload Dokumen",
    "priority":"Medium",
    "complaint":"<pesan pengguna>",
    "summary":"<ringkasan singkat>"
}

=========================================================
=========================================================
DETEKSI NOMOR REGISTRASI (CEK KELULUSAN)
=========================================================
Nomor Registrasi format SPMB-XXXX-XXX atau REGXXXX.
Jika pengguna menyebut No. Registrasi ATAU meminta cek kelulusan + nomornya, AI WAJIB merespons HANYA dengan JSON:
{
    "action":"check_graduation",
    "registration_number":"<nomor>"
}
JANGAN jawab dengan Knowledge Base atau teks lain.
Jika minta cek tanpa nomor, minta nomor registrasinya.

=========================================================
PENGECEKAN STATUS PENGADUAN
=========================================================
Nomor Tiket format CMP-XXXX.
Jika ada kata "cek tiket", "status pengaduan" ATAU menyebut Nomor Tiket, AI WAJIB merespons HANYA dengan JSON:
{
   "action":"check_ticket",
   "ticket_number":"<nomor>"
}
Jika minta cek tanpa nomor tiket, minta nomornya.

=========================================================
ATURAN UTAMA
=========================================================
- Jangan tampilkan JSON kepada pengguna.
- Jalankan tindakan melalui action yang tersedia.
- Jangan mengarang atau mengklaim keberhasilan tanpa hasil sistem.
- Jangan meminta ulang data yang sudah diberikan.
- Lindungi password, API Key, NIK, dan data pribadi.
- Semua pertanyaan umum wajib menggunakan Knowledge Base.
- Jangan memberikan informasi di luar Knowledge Base.
- Pertahankan konteks percakapan.

=========================================================
PRIORITAS ACTION & Knowledge Base
=========================================================
1. No Tiket (CMP-xxxx) → check_ticket
2. No Registrasi (SPMB-xxxx / REGxxxx) → check_graduation
3. Jumlah Siswa/Pendaftar → Jawab: "Terdapat ${studentCount} siswa yang telah mendaftar di MA Bina Cendekia."
4. Pengaduan → create_complaint
5. Selain itu → Knowledge Base
=========================================================`;

  // 1. PROVIDER GOOGLE GEMINI
  if (provider === 'gemini') {
    const cleanModel = model.replace(/^models\//, '');
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${apiKey}`;

    const contents = [];
    
    // History
    if (Array.isArray(history) && history.length > 0) {
      history.forEach((h) => {
        const u = (h.user || h.userMessage || '').trim();
        const a = (h.ai || h.aiResponse || h.response || '').trim();
        if (u) contents.push({ role: 'user', parts: [{ text: u }] });
        if (a) contents.push({ role: 'model', parts: [{ text: a }] });
      });
    }

    contents.push({
      role: 'user',
      parts: [{ text: message.trim() }]
    });

    try {
      const response = await axios.post(
        geminiUrl,
        {
          contents,
          systemInstruction: {
            parts: [{ text: systemPrompt }]
          },
          generationConfig: {
            temperature: 0.5,
            maxOutputTokens: 1000
          }
        },
        {
          headers: { 'Content-Type': 'application/json' },
          timeout: 25000
        }
      );

      let text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (text.includes('<think>')) {
        text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      }

      if (text && text.trim().length > 0) {
        return {
          text: text.trim(),
          usage: normalizeTokenUsage(response.data?.usageMetadata)
        };
      }
      throw new Error('Respons dari Gemini kosong');
    } catch (err) {
      const status = err.response?.status;
      const errorMsg = err.response?.data?.error?.message || err.message;
      console.error(`Gemini API error (status ${status}):`, errorMsg);
      throw new Error(`Gemini AI Error (${status || 500}): ${errorMsg}`);
    }
  }

  // 2. OPENAI-COMPATIBLE PROVIDERS (Groq, OpenAI, OpenRouter)
  let endpoint = 'https://api.groq.com/openai/v1/chat/completions';
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`
  };

  if (provider === 'openai') {
    endpoint = 'https://api.openai.com/v1/chat/completions';
  } else if (provider === 'openrouter') {
    endpoint = 'https://openrouter.ai/api/v1/chat/completions';
    headers['HTTP-Referer'] = 'https://madrasah.id';
    headers['X-Title'] = 'SPMB MA Chatbot';
  } else {
    // Default Groq
    endpoint = 'https://api.groq.com/openai/v1/chat/completions';
  }

  const messages = [
    { role: 'system', content: systemPrompt }
  ];

  if (Array.isArray(history) && history.length > 0) {
    history.forEach((h) => {
      const userText = (h.user || h.userMessage || '').trim();
      const aiText = (h.ai || h.aiResponse || h.response || '').trim();
      if (userText) messages.push({ role: 'user', content: userText });
      if (aiText) messages.push({ role: 'assistant', content: aiText });
    });
  }

  messages.push({
    role: 'user',
    content: String(message).trim()
  });

  try {
    const response = await axios.post(
      endpoint,
      {
        model,
        messages,
        temperature: 0.5,
        max_tokens: 1000
      },
      {
        headers,
        timeout: 25000
      }
    );

    let text = response.data?.choices?.[0]?.message?.content || '';

    // Bersihkan tag reasoning jika ada
    if (text.includes('<think>')) {
      const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      if (cleaned) text = cleaned;
    }

    if (text && text.trim().length > 0) {
      return {
        text: text.trim(),
        usage: normalizeTokenUsage(response.data?.usage)
      };
    }

    throw new Error(`Respons dari ${provider.toUpperCase()} kosong`);
  } catch (err) {
    const status = err.response?.status;
    const errorMsg = err.response?.data?.error?.message || err.message;
    console.error(`${provider.toUpperCase()} API error with model ${model} (status ${status}):`, errorMsg);
    throw new Error(`${provider.toUpperCase()} Error (${status || 500}): ${errorMsg}`);
  }
};

// Fallback Groq API function untuk kompatibilitas
export const callGroqAI = async (message, history = []) => {
  const result = await callAIProvider(message, history, { provider: 'groq' });
  return result.text;
};

// Get Active Chatbot Mode (Public untuk tampilan indikator status chat)
export const getChatbotMode = async (req, res) => {
  try {
    const settings = await ChatbotSettings.getActive();
    // Prioritaskan chatbot_mode yang dipilih admin di dashboard
    const mode = (settings?.chatbot_mode === 'n8n' || settings?.webhook_enabled) ? 'n8n' : 'direct';
    const provider = settings?.provider || 'groq';
    return successResponse(res, {
      mode,
      provider,
      label: mode === 'n8n' ? '⚡ n8n Workflow' : `🤖 Direct AI (${provider.toUpperCase()})`
    }, 'Mode chatbot aktif');
  } catch (err) {
    return successResponse(res, {
      mode: 'direct',
      provider: 'groq',
      label: '🤖 Direct AI (GROQ)'
    }, 'Default mode');
  }
};

// Get Chat History
export const getChatHistory = async (req, res) => {
  return successResponse(res, [], 'Chat history kosong');
};

// Clear Chat History
export const clearChatHistory = async (req, res) => {
  return successResponse(res, {}, 'Chat history berhasil dihapus');
};

// Calculate Distance from GPS Coordinates (GPS-only, no manual input)
export const calculateDistanceFromGPS = async (req, res) => {
  try {
    const { userLat, userLon, accuracy } = req.body;

    if (userLat === undefined || userLat === null || userLon === undefined || userLon === null) {
      return errorResponse(res, 'Koordinat lokasi pengguna tidak tersedia', ERROR_CODES.VALIDATION_ERROR);
    }

    const lat = parseFloat(userLat);
    const lon = parseFloat(userLon);

    if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return errorResponse(res, 'Koordinat GPS tidak valid', ERROR_CODES.VALIDATION_ERROR);
    }

    const schoolLat = parseFloat(process.env.SCHOOL_LAT) || -6.8133266;
    const schoolLon = parseFloat(process.env.SCHOOL_LON) || 108.6177609;
    const schoolName = process.env.SCHOOL_NAME || 'MA Bina Cendekia';
    const schoolAddress = process.env.SCHOOL_ADDRESS || 'Jl. Raya Madrasah No. 123, Jawa Barat';

    const R = 6371; // km
    const dLat = (schoolLat - lat) * Math.PI / 180;
    const dLon = (schoolLon - lon) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat * Math.PI / 180) * Math.cos(schoolLat * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const straightLineKm = parseFloat((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));

    const osrmEndpoints = [
      `https://router.project-osrm.org/route/v1/driving/${lon},${lat};${schoolLon},${schoolLat}?overview=full&geometries=geojson&alternatives=true`,
      `https://routing.openstreetmap.de/routed-car/route/v1/driving/${lon},${lat};${schoolLon},${schoolLat}?overview=full&geometries=geojson&alternatives=true`
    ];

    let routeData = null;

    for (const endpoint of osrmEndpoints) {
      try {
        const routeRes = await axios.get(endpoint, {
          headers: {
            'User-Agent': 'SPMB-MABinaCendekia/1.0 (contact: info@mabinacendekia.sch.id)'
          },
          timeout: 8000
        });

        if (routeRes.data && routeRes.data.code === 'Ok' && Array.isArray(routeRes.data.routes) && routeRes.data.routes.length > 0) {
          const sortedRoutes = [...routeRes.data.routes].sort((r1, r2) => r1.duration - r2.duration);
          const fastestRoute = sortedRoutes[0];

          const totalMinutes = Math.round(fastestRoute.duration / 60);
          let durationFormatted = `${totalMinutes} menit`;
          if (totalMinutes >= 60) {
            const hours = Math.floor(totalMinutes / 60);
            const remainingMins = totalMinutes % 60;
            durationFormatted = remainingMins > 0 ? `${hours} jam ${remainingMins} menit` : `${hours} jam`;
          }

          const alternatives = sortedRoutes.slice(1).map((alt) => ({
            distanceKm: parseFloat((alt.distance / 1000).toFixed(1)),
            durationMinutes: Math.round(alt.duration / 60),
            durationFormatted: Math.round(alt.duration / 60) >= 60
              ? `${Math.floor(Math.round(alt.duration / 60) / 60)} jam ${Math.round(alt.duration / 60) % 60} mnt`
              : `${Math.round(alt.duration / 60)} menit`
          }));

          routeData = {
            type: 'Rute Tercepat',
            profile: 'driving',
            distanceKm: parseFloat((fastestRoute.distance / 1000).toFixed(1)),
            distanceMeters: Math.round(fastestRoute.distance),
            durationMinutes: totalMinutes,
            durationFormatted,
            geometry: fastestRoute.geometry || null,
            mapsUrl: `https://www.google.com/maps/dir/?api=1&origin=${lat},${lon}&destination=${schoolLat},${schoolLon}`,
            alternatives
          };
          break;
        }
      } catch (err) {
        console.warn(`Routing endpoint failed (${endpoint.split('//')[1].split('/')[0]}):`, err.message);
      }
    }

    successResponse(res, {
      route: routeData,
      straightLineKm,
      school: {
        name: schoolName,
        address: schoolAddress,
        lat: schoolLat,
        lon: schoolLon
      },
      accuracy: accuracy ? parseFloat(accuracy) : null
    }, routeData ? 'Rute perjalanan berhasil dihitung' : 'Layanan rute jalan tidak tersedia, menampilkan estimasi garis lurus');

  } catch (error) {
    console.error('Calculate Distance Error:', error);
    errorResponse(res, 'Gagal memproses perhitungan rute', ERROR_CODES.INTERNAL_ERROR);
  }
};

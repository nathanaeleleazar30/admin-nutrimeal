const path = require('path');
const { spawn } = require('child_process');
const mealModel = require('../model/mealModel');
const { generateWithGemini } = require('../lib/geminiPlanner');

function runPythonFallback(payload) {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, '..', 'ai', 'ai_planner.py');
    const pythonProcess = spawn('python', [scriptPath]);

    let stdoutData = '';
    let stderrData = '';

    pythonProcess.stdin.write(JSON.stringify(payload));
    pythonProcess.stdin.end();

    pythonProcess.stdout.on('data', (data) => {
      stdoutData += data.toString();
    });

    pythonProcess.stderr.on('data', (data) => {
      stderrData += data.toString();
    });

    pythonProcess.on('error', (err) => {
      reject(err);
    });

    pythonProcess.on('close', (code) => {
      if (code !== 0 && !stdoutData) {
        return reject(new Error(stderrData || `Python exited with code ${code}`));
      }
      try {
        resolve(JSON.parse(stdoutData));
      } catch (parseErr) {
        reject(new Error(`Gagal menguraikan output fallback solver: ${parseErr.message}`));
      }
    });
  });
}

const aiPlannerController = {
  // POST /api/ai-planner/generate
  async generate(req, res, next) {
    try {
      const {
        event_type,
        eventType,
        pax,
        budget,
        taste_preference,
        tastePreference,
        notes,
        catatan,
        date,
      } = req.body;

      const finalEventType = event_type || eventType || 'Rapat Kantor';
      const finalPax = Number(pax || 0);
      const finalBudget = Number(budget || 0);
      const finalTastePref = taste_preference || tastePreference || 'Semua';
      const finalNotes = notes || catatan || null;

      if (!finalPax || finalPax <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Jumlah peserta (pax) harus lebih besar dari 0.',
        });
      }

      if (!finalBudget || finalBudget <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Anggaran total harus lebih besar dari Rp 0.',
        });
      }

      // 1. Ambil semua menu yang aktif dari database
      const allMeals = await mealModel.getAll();
      const activeMeals = allMeals.filter((m) => m.is_available === 1 || m.is_available === true);

      if (!activeMeals || activeMeals.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Saat ini belum ada menu masakan yang aktif di dapur NutriMeal.',
        });
      }

      // 2. Utamakan Google Gemini AI (Hybrid AI + Validator Matematis)
      if (process.env.GEMINI_API_KEY) {
        try {
          const geminiResult = await generateWithGemini({
            meals: activeMeals,
            eventType: finalEventType,
            pax: finalPax,
            budget: finalBudget,
            tastePreference: finalTastePref,
            notes: finalNotes,
          });

          if (!geminiResult.success) {
            return res.status(geminiResult.statusCode || 422).json({
              success: false,
              message: geminiResult.message,
            });
          }

          return res.status(200).json(geminiResult);
        } catch (geminiErr) {
          console.warn(
            '⚠️ [AI Planner] Gemini gagal/timeout, fallback ke solver lokal:',
            geminiErr.message
          );
        }
      }

      // 3. Fallback ke Python Optimization Engine jika Gemini tidak tersedia / gagal
      const payload = {
        event_type: finalEventType,
        pax: finalPax,
        budget: finalBudget,
        taste_preference: finalTastePref,
        date: date || null,
        meals: activeMeals,
      };

      const result = await runPythonFallback(payload);
      if (!result.success) {
        return res.status(422).json({
          success: false,
          message: result.message || 'Optimasi paket tidak menemukan solusi yang layak.',
        });
      }

      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  },
};

module.exports = aiPlannerController;

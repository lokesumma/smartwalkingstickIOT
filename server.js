import express from 'express';
import cors from 'cors';
import sqlite3 from 'sqlite3';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Initialize SQLite Database
const dbPath = path.resolve(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error opening database', err.message);
    } else {
        console.log('Connected to the SQLite database.');
        // Create table if it doesn't exist
        db.run(`CREATE TABLE IF NOT EXISTS sensor_data (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            lat REAL,
            lon REAL,
            front INTEGER,
            left_side INTEGER,
            right_side INTEGER,
            fsr1 INTEGER,
            fsr2 INTEGER,
            ldr INTEGER,
            rain INTEGER,
            water INTEGER,
            fall INTEGER
        )`);
    }
});

// API Endpoint 1: Receive data from Arduino (/api/data)
// Example: /api/data?lat=17.385&lon=78.486&front=10&left=15&right=20&fsr1=40&fsr2=50&ldr=100&rain=0&water=0&fall=0
app.get('/api/data', (req, res) => {
    // API Key validation (optional but recommended)
    const apiKey = req.query.apikey || req.headers['x-api-key'];
    if (process.env.VITE_API_KEY && apiKey !== process.env.VITE_API_KEY) {
        return res.status(401).json({ success: false, error: 'Unauthorized: Invalid API Key' });
    }

    const {
        lat, lon, front, left, right, fsr1, fsr2, ldr, rain, water, fall
    } = req.query;

    // Validate if any data is provided
    if (Object.keys(req.query).length === 0 || (!front && !fsr1 && !lat && !fall)) {
         return res.status(400).json({ success: false, error: 'No data provided or invalid parameters.' });
    }

    // Insert into database
    const stmt = db.prepare(`INSERT INTO sensor_data (
        lat, lon, front, left_side, right_side, fsr1, fsr2, ldr, rain, water, fall
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

    stmt.run([
        parseFloat(lat) || 0,
        parseFloat(lon) || 0,
        parseInt(front) || 0,
        parseInt(left) || 0,
        parseInt(right) || 0,
        parseInt(fsr1) || 0,
        parseInt(fsr2) || 0,
        parseInt(ldr) || 0,
        parseInt(rain) || 0,
        parseInt(water) || 0,
        parseInt(fall) || 0
    ], function(err) {
        if (err) {
            console.error('Error inserting data:', err.message);
            return res.status(500).json({ success: false, error: 'Database error' });
        }
        res.status(200).json({ success: true, message: 'Data saved successfully', id: this.lastID });
    });
    stmt.finalize();
});

// API Endpoint 2: Fetch the latest data for the Frontend (/api/latest)
app.get('/api/latest', (req, res) => {
    db.get(`SELECT * FROM sensor_data ORDER BY timestamp DESC LIMIT 1`, (err, row) => {
        if (err) {
            console.error('Error fetching latest data:', err.message);
            return res.status(500).json({ success: false, error: 'Database error' });
        }
        if (!row) {
             // Return default mock data if DB is empty to prevent frontend crash
            return res.status(200).json({
                success: true,
                data: {
                    lat: 17.3850,
                    lon: 78.4867,
                    front: 0,
                    left_side: 0,
                    right_side: 0,
                    fsr1: 0,
                    fsr2: 0,
                    ldr: 0,
                    rain: 0,
                    water: 0,
                    fall: 0,
                    timestamp: new Date().toISOString()
                }
            });
        }
        res.status(200).json({ success: true, data: row });
    });
});

// API Endpoint 3: Reset alert status (/api/reset-alert)
app.post('/api/reset-alert', (req, res) => {
    // We update the latest record's fall status to 0 to acknowledge the alert
    db.run(`UPDATE sensor_data SET fall = 0 WHERE id = (SELECT id FROM sensor_data ORDER BY timestamp DESC LIMIT 1)`, function(err) {
        if (err) {
            return res.status(500).json({ success: false, error: 'Failed to reset alert' });
        }
        res.status(200).json({ success: true, message: 'Alert reset successfully' });
    });
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

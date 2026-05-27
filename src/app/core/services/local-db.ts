import { Injectable } from '@angular/core';
import initSqlJs, { Database } from 'sql.js';

@Injectable({
  providedIn: 'root',
})
export class LocalDbService {
  private db!: Database;
  private isInitialized = false;
  private initPromise: Promise<void> | null = null;

  constructor() {}

  async initDb() {
    if (this.isInitialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const SQL = await initSqlJs({
      locateFile: file => `https://unpkg.com/sql.js@1.14.1/dist/${file}`
    });

    const savedDb = localStorage.getItem('pokemon_local_db');
    if (savedDb) {
      const uInt8Array = new Uint8Array(savedDb.split(',').map(Number));
      this.db = new SQL.Database(uInt8Array);
    } else {
      this.db = new SQL.Database();
      this.createTables();
    }
        this.isInitialized = true;
    })();
    
    return this.initPromise;
  }

  private createTables() {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS configuracion_usuario (
        id INTEGER PRIMARY KEY,
        dark_mode BOOLEAN DEFAULT 1
      );
      
      CREATE TABLE IF NOT EXISTS cache_cartas (
        pokemon_id INTEGER PRIMARY KEY,
        datos_carta TEXT NOT NULL
      );
      
      CREATE TABLE IF NOT EXISTS partidas_computadora (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        estado_guardado TEXT NOT NULL
      );
      
      CREATE TABLE IF NOT EXISTS historial_local (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fecha DATETIME DEFAULT CURRENT_TIMESTAMP,
        resultado VARCHAR(50) NOT NULL
      );
      
      INSERT OR IGNORE INTO configuracion_usuario (id, dark_mode) VALUES (1, 1);
    `);
    this.saveToLocalStorage();
  }

  public saveToLocalStorage() {
    if (!this.db) return;
    const data = this.db.export();
    localStorage.setItem('pokemon_local_db', data.toString());
  }

  get database(): Database {
    if (!this.isInitialized) {
      throw new Error('Database is not initialized. Call initDb() first.');
    }
    return this.db;
  }
}

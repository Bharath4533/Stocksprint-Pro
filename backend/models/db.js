const fs = require('fs');
const path = require('path');
const config = require('../config/config');
const supabaseService = require('../services/supabaseService');

class Database {
  constructor() {
    this.dbPath = config.DB_PATH;
    this.seedPath = config.SEED_PATH;
    this.data = null;
    this._syncTimer = null;
    this._dirtyCollections = new Set();
    this.init();
  }

  init() {
    try {
      const dataDir = path.dirname(this.dbPath);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }

      if (!fs.existsSync(this.dbPath)) {
        this.resetToSeed(false);
      } else {
        const raw = fs.readFileSync(this.dbPath, 'utf8');
        this.data = JSON.parse(raw);
        this.ensureSchema();
      }
    } catch (err) {
      console.error('Failed to load database, falling back to seed:', err.message);
      this.resetToSeed(false);
    }

    // Asynchronously hydrate from Supabase if configured (non-blocking startup)
    this.ready = supabaseService.hydrateDatabase(this).catch(() => false);
  }

  ensureSchema() {
    const required = [
      'users', 'funds', 'indices', 'securities', 'mutualFunds', 'sips',
      'ipos', 'ipoApplications', 'watchlists', 'holdings', 'positions',
      'orders', 'fundTransactions', 'alerts', 'notifications', 'news',
      'supportTickets', 'auditLogs'
    ];
    let modified = false;
    for (const key of required) {
      if (!Array.isArray(this.data[key])) {
        this.data[key] = [];
        modified = true;
      }
    }
    if (modified) {
      this.saveLocalOnly();
    }
  }

  resetToSeed(syncCloud = true) {
    const rawSeed = fs.readFileSync(this.seedPath, 'utf8');
    this.data = JSON.parse(rawSeed);
    this.saveLocalOnly();
    if (syncCloud) {
      supabaseService.syncAll(this.data).catch(() => { });
    }
  }

  saveLocalOnly() {
    try {
      const tempPath = `${this.dbPath}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tempPath, this.dbPath);
    } catch (err) {
      console.error('Failed to atomically write DB:', err);
    }
  }

  save(collectionName = null) {
    this.saveLocalOnly();

    if (Array.isArray(collectionName)) {
      collectionName.forEach(c => this._dirtyCollections.add(c));
    } else if (collectionName) {
      this._dirtyCollections.add(collectionName);
    } else {
      // Fallback if an unknown caller invokes db.save() without a collection name
      for (const col of ['users', 'funds', 'watchlists', 'holdings', 'positions', 'orders', 'sips', 'ipoApplications', 'alerts', 'notifications', 'supportTickets']) {
        this._dirtyCollections.add(col);
      }
    }

    if (this._syncTimer) clearTimeout(this._syncTimer);
    this._syncTimer = setTimeout(() => {
      const cols = [...this._dirtyCollections];
      this._dirtyCollections.clear();
      for (const col of cols) {
        if (this.data[col] && this.data[col].length > 0) {
          supabaseService.upsertCollection(col, this.data[col]).catch(() => { });
        }
      }
    }, 250);
    if (this._syncTimer.unref) this._syncTimer.unref();
  }

  // Generic Query Helpers
  getCollection(name) {
    if (!this.data[name]) {
      this.data[name] = [];
    }
    return this.data[name];
  }

  find(collectionName, predicate) {
    const col = this.getCollection(collectionName);
    return predicate ? col.filter(predicate) : [...col];
  }

  findOne(collectionName, predicate) {
    const col = this.getCollection(collectionName);
    return col.find(predicate) || null;
  }

  insert(collectionName, item) {
    const col = this.getCollection(collectionName);
    col.push(item);
    this.saveLocalOnly();
    supabaseService.syncRecord(collectionName, item).catch(() => { });
    return item;
  }

  update(collectionName, predicate, updater) {
    const col = this.getCollection(collectionName);
    let count = 0;
    const updatedItems = [];
    for (let i = 0; i < col.length; i++) {
      if (predicate(col[i])) {
        if (typeof updater === 'function') {
          col[i] = updater(col[i]);
        } else {
          col[i] = { ...col[i], ...updater };
        }
        updatedItems.push(col[i]);
        count++;
      }
    }
    if (count > 0) {
      this.saveLocalOnly();
      supabaseService.upsertCollection(collectionName, updatedItems).catch(() => { });
    }
    return count;
  }

  remove(collectionName, predicate) {
    const col = this.getCollection(collectionName);
    const removedItems = col.filter(predicate);
    if (removedItems.length > 0) {
      this.data[collectionName] = col.filter(item => !predicate(item));
      this.saveLocalOnly();
      for (const item of removedItems) {
        supabaseService.deleteRecord(collectionName, item).catch(() => { });
      }
      return true;
    }
    return false;
  }
}

const db = new Database();
module.exports = db;

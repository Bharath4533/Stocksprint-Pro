// Supabase Database Service & Synchronization Layer for StockSprint Pro

const { supabase, isConfigured, hasServiceRole } = require('../config/supabase');

// Ordered to satisfy foreign-key dependencies during seeding and hydration
const COLLECTION_ORDER = [
  'users',
  'securities',
  'indices',
  'mutualFunds',
  'ipos',
  'news',
  'funds',
  'watchlists',
  'sips',
  'ipoApplications',
  'holdings',
  'positions',
  'orders',
  'fundTransactions',
  'alerts',
  'notifications',
  'supportTickets',
  'auditLogs',
];

const TABLE_CONFIG = {
  users: { table: 'users', pk: 'id' },
  funds: { table: 'funds', pk: 'user_id', localPk: 'userId' },
  indices: { table: 'indices', pk: 'symbol' },
  securities: { table: 'securities', pk: 'symbol' },
  mutualFunds: { table: 'mutual_funds', pk: 'id' },
  sips: { table: 'sips', pk: 'id' },
  ipos: { table: 'ipos', pk: 'id' },
  ipoApplications: { table: 'ipo_applications', pk: 'id' },
  watchlists: { table: 'watchlists', pk: 'id' },
  holdings: { table: 'holdings', pk: 'id' },
  positions: { table: 'positions', pk: 'id' },
  orders: { table: 'orders', pk: 'id' },
  fundTransactions: { table: 'transactions', pk: 'id' },
  alerts: { table: 'alerts', pk: 'id' },
  notifications: { table: 'notifications', pk: 'id' },
  news: { table: 'news', pk: 'id' },
  supportTickets: { table: 'support_tickets', pk: 'id' },
  auditLogs: { table: 'audit_logs', pk: 'id' },
};

function toNum(v, fallback = 0) {
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toRow(collection, item) {
  switch (collection) {
    case 'users':
      return {
        id: item.id,
        name: item.name,
        email: item.email,
        password_hash: item.passwordHash || '',
        password: item.password || '',
        role: item.role || 'USER',
        kyc_status: item.kycStatus || 'PENDING',
        is_demo: Boolean(item.isDemo),
        phone: item.phone || null,
        pan: item.pan || null,
        aadhaar_masked: item.aadhaarMasked || null,
        dob: item.dob || null,
        address: item.address || null,
        bank_account: item.bankAccount || null,
        nominee: item.nominee || null,
        risk_profile: item.riskProfile || 'GROWTH',
        two_factor_enabled: Boolean(item.twoFactorEnabled),
        theme_preference: item.themePreference || 'dark',
        created_at: item.createdAt || new Date().toISOString(),
        updated_at: item.updatedAt || new Date().toISOString(),
      };
    case 'funds':
      return {
        user_id: item.userId,
        available_cash: toNum(item.availableCash),
        used_margin: toNum(item.usedMargin),
        total_simulated_capital: toNum(item.totalSimulatedCapital, toNum(item.availableCash)),
        withdrawable_amount: toNum(item.withdrawableAmount, toNum(item.availableCash)),
        pending_deposits: toNum(item.pendingDeposits),
        pending_withdrawals: toNum(item.pendingWithdrawals),
        updated_at: item.updatedAt || new Date().toISOString(),
      };
    case 'indices':
      return {
        symbol: item.symbol,
        name: item.name,
        value: toNum(item.value),
        prev_close: toNum(item.prevClose),
        open: toNum(item.open, toNum(item.value)),
        high: toNum(item.high, toNum(item.value)),
        low: toNum(item.low, toNum(item.value)),
        change: toNum(item.change),
        percent_change: toNum(item.percentChange),
        updated_at: new Date().toISOString(),
      };
    case 'securities':
      return {
        symbol: item.symbol,
        name: item.name,
        isin: item.isin || null,
        exchange: item.exchange || 'NSE',
        sector: item.sector || null,
        cap: item.cap || null,
        lot_size: toNum(item.lotSize, 1),
        price: toNum(item.price),
        prev_close: toNum(item.prevClose),
        open: toNum(item.open, toNum(item.price)),
        high: toNum(item.high, toNum(item.price)),
        low: toNum(item.low, toNum(item.price)),
        close: toNum(item.close, toNum(item.price)),
        change: toNum(item.change),
        percent_change: toNum(item.percentChange),
        volume: Math.trunc(toNum(item.volume)),
        value: toNum(item.value),
        market_cap: toNum(item.marketCap),
        fundamentals: item.fundamentals || {},
        financials: item.financials || {},
        updated_at: new Date().toISOString(),
      };
    case 'mutualFunds':
      return {
        id: item.id,
        name: item.name,
        category: item.category,
        nav: toNum(item.nav),
        change: toNum(item.change),
        returns_1y: item.returns1Y || null,
        returns_3y: item.returns3Y || null,
        returns_5y: item.returns5Y || null,
        aum: item.aum || null,
        expense_ratio: item.expenseRatio || null,
        risk: item.risk || null,
        min_sip_amount: toNum(item.minSipAmount, 500),
        min_lumpsum: toNum(item.minLumpsum, 500),
        fund_manager: item.fundManager || null,
        top_holdings: Array.isArray(item.topHoldings) ? item.topHoldings : [],
        updated_at: new Date().toISOString(),
      };
    case 'sips':
      return {
        id: item.id,
        user_id: item.userId,
        fund_id: item.fundId,
        fund_name: item.fundName || null,
        amount: toNum(item.amount),
        frequency: item.frequency || 'Monthly',
        sip_date: Math.trunc(toNum(item.sipDate, 10)),
        status: item.status || 'Active',
        installments_paid: Math.trunc(toNum(item.installmentsPaid, 1)),
        total_invested: toNum(item.totalInvested, toNum(item.amount)),
        current_value: toNum(item.currentValue, toNum(item.amount)),
        next_due_date: item.nextDueDate || null,
        created_at: item.createdAt || new Date().toISOString(),
      };
    case 'ipos':
      return {
        id: item.id,
        company: item.company,
        symbol: item.symbol,
        price_band: item.priceBand,
        lot_size: Math.trunc(toNum(item.lotSize, 1)),
        issue_size: item.issueSize,
        open_date: item.openDate,
        close_date: item.closeDate,
        listing_date: item.listingDate,
        status: item.status || 'OPEN',
        subscription: item.subscription || null,
        gmp: item.gmp || null,
        min_investment: toNum(item.minInvestment),
        description: item.description || null,
      };
    case 'ipoApplications':
      return {
        id: item.id,
        user_id: item.userId,
        ipo_id: item.ipoId,
        company: item.company || null,
        lots: Math.trunc(toNum(item.lots, 1)),
        shares: Math.trunc(toNum(item.shares)),
        bid_price: toNum(item.bidPrice),
        upi_id: item.upiId,
        amount_blocked: toNum(item.amountBlocked),
        status: item.status || 'Submitted',
        applied_at: item.appliedAt || new Date().toISOString(),
        created_at: item.createdAt || item.appliedAt || new Date().toISOString(),
      };
    case 'watchlists':
      return {
        id: item.id,
        user_id: item.userId,
        name: item.name,
        symbols: Array.isArray(item.symbols) ? item.symbols : [],
        created_at: item.createdAt || new Date().toISOString(),
        updated_at: item.updatedAt || new Date().toISOString(),
      };
    case 'holdings':
      return {
        id: item.id,
        user_id: item.userId,
        symbol: item.symbol,
        company_name: item.companyName || null,
        product_type: item.productType || 'CNC',
        quantity: Math.trunc(toNum(item.quantity)),
        average_buy_price: toNum(item.averageBuyPrice),
        invested_value: toNum(item.investedValue),
        current_price: toNum(item.currentPrice),
        current_value: toNum(item.currentValue),
        unrealized_pnl: toNum(item.unrealizedPnL),
        unrealized_pnl_percent: toNum(item.unrealizedPnLPercent),
        created_at: item.createdAt || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    case 'positions':
      return {
        id: item.id,
        user_id: item.userId,
        symbol: item.symbol,
        side: item.side,
        product_type: item.productType || 'MIS',
        quantity: Math.trunc(toNum(item.quantity)),
        average_price: toNum(item.averagePrice),
        current_price: toNum(item.currentPrice),
        status: item.status || 'OPEN',
        unrealized_pnl: toNum(item.unrealizedPnL),
        realized_pnl: toNum(item.realizedPnL),
        opened_at: item.openedAt || new Date().toISOString(),
        closed_at: item.closedAt || null,
        created_at: item.createdAt || item.openedAt || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    case 'orders':
      return {
        id: item.id,
        user_id: item.userId,
        symbol: item.symbol,
        exchange: item.exchange || 'NSE',
        side: item.side,
        order_type: item.orderType,
        product_type: item.productType,
        quantity: Math.trunc(toNum(item.quantity)),
        price: toNum(item.price),
        trigger_price: toNum(item.triggerPrice),
        charges: toNum(item.charges),
        status: item.status,
        status_message: item.statusMessage || null,
        is_simulated: item.isSimulated !== false,
        charges_breakdown: item.chargesBreakdown || {},
        created_at: item.createdAt || new Date().toISOString(),
        executed_at: item.executedAt || null,
        cancelled_at: item.cancelledAt || null,
      };
    case 'fundTransactions':
      return {
        id: item.id,
        user_id: item.userId,
        type: item.type,
        amount: toNum(item.amount),
        status: item.status || 'SUCCESS',
        payment_method: item.paymentMethod || null,
        reference_id: item.referenceId || null,
        description: item.description || null,
        created_at: item.createdAt || new Date().toISOString(),
      };
    case 'alerts':
      return {
        id: item.id,
        user_id: item.userId,
        symbol: item.symbol,
        condition: item.condition,
        target_value: toNum(item.targetValue),
        status: item.status || 'ACTIVE',
        created_at: item.createdAt || new Date().toISOString(),
      };
    case 'notifications':
      return {
        id: item.id,
        user_id: item.userId,
        title: item.title,
        message: item.message,
        type: item.type || 'SYSTEM',
        is_read: Boolean(item.isRead),
        created_at: item.createdAt || new Date().toISOString(),
      };
    case 'news':
      return {
        id: item.id,
        title: item.title,
        summary: item.summary || null,
        source: item.source || null,
        category: item.category || null,
        timestamp: item.timestamp || new Date().toISOString(),
        related_symbols: Array.isArray(item.relatedSymbols) ? item.relatedSymbols : [],
      };
    case 'supportTickets':
      return {
        id: item.id,
        user_id: item.userId,
        subject: item.subject,
        category: item.category || 'General Inquiry',
        description: item.description,
        status: item.status || 'Open',
        response: item.response || null,
        created_at: item.createdAt || new Date().toISOString(),
        resolved_at: item.resolvedAt || null,
      };
    case 'auditLogs':
      return {
        id: item.id,
        user_id: item.userId || 'SYSTEM',
        action: item.action,
        details: typeof item.details === 'string' ? item.details : JSON.stringify(item.details || ''),
        ip_address: item.ipAddress || '127.0.0.1',
        status: item.status || 'SUCCESS',
        created_at: item.timestamp || item.createdAt || new Date().toISOString(),
      };
    default:
      return item;
  }
}

function fromRow(collection, row) {
  switch (collection) {
    case 'users':
      return {
        id: row.id,
        email: row.email,
        passwordHash: row.password_hash || '',
        password: row.password || undefined,
        name: row.name,
        phone: row.phone || '',
        role: row.role || 'USER',
        isDemo: Boolean(row.is_demo),
        kycStatus: row.kyc_status || 'PENDING',
        pan: row.pan || '',
        aadhaarMasked: row.aadhaar_masked || undefined,
        dob: row.dob || '',
        address: row.address || '',
        bankAccount: row.bank_account || null,
        nominee: row.nominee || null,
        riskProfile: row.risk_profile || 'GROWTH',
        twoFactorEnabled: Boolean(row.two_factor_enabled),
        themePreference: row.theme_preference || 'dark',
        createdAt: row.created_at,
      };
    case 'funds':
      return {
        userId: row.user_id,
        availableCash: toNum(row.available_cash),
        usedMargin: toNum(row.used_margin),
        totalSimulatedCapital: toNum(row.total_simulated_capital),
        withdrawableAmount: toNum(row.withdrawable_amount),
        pendingDeposits: toNum(row.pending_deposits),
        pendingWithdrawals: toNum(row.pending_withdrawals),
        updatedAt: row.updated_at,
      };
    case 'indices':
      return {
        symbol: row.symbol,
        name: row.name,
        value: toNum(row.value),
        change: toNum(row.change),
        percentChange: toNum(row.percent_change),
        open: toNum(row.open),
        high: toNum(row.high),
        low: toNum(row.low),
        prevClose: toNum(row.prev_close),
      };
    case 'securities':
      return {
        symbol: row.symbol,
        name: row.name,
        isin: row.isin || undefined,
        exchange: row.exchange || 'NSE',
        price: toNum(row.price),
        change: toNum(row.change),
        percentChange: toNum(row.percent_change),
        open: toNum(row.open),
        high: toNum(row.high),
        low: toNum(row.low),
        prevClose: toNum(row.prev_close),
        volume: toNum(row.volume),
        value: toNum(row.value),
        cap: row.cap,
        sector: row.sector,
        lotSize: toNum(row.lot_size, 1),
        fundamentals: row.fundamentals || {},
        financials: row.financials || {},
      };
    case 'mutualFunds':
      return {
        id: row.id,
        name: row.name,
        category: row.category,
        nav: toNum(row.nav),
        change: toNum(row.change),
        returns1Y: row.returns_1y,
        returns3Y: row.returns_3y,
        returns5Y: row.returns_5y,
        aum: row.aum,
        expenseRatio: row.expense_ratio,
        risk: row.risk,
        minSipAmount: toNum(row.min_sip_amount, 500),
        minLumpsum: toNum(row.min_lumpsum, 500),
        fundManager: row.fund_manager,
        topHoldings: row.top_holdings || [],
      };
    case 'sips':
      return {
        id: row.id,
        userId: row.user_id,
        fundId: row.fund_id,
        fundName: row.fund_name,
        amount: toNum(row.amount),
        frequency: row.frequency || 'Monthly',
        sipDate: toNum(row.sip_date, 10),
        status: row.status || 'Active',
        installmentsPaid: toNum(row.installments_paid, 1),
        totalInvested: toNum(row.total_invested),
        currentValue: toNum(row.current_value),
        nextDueDate: row.next_due_date,
        createdAt: row.created_at,
      };
    case 'ipos':
      return {
        id: row.id,
        company: row.company,
        symbol: row.symbol,
        status: row.status,
        issueSize: row.issue_size,
        priceBand: row.price_band,
        lotSize: toNum(row.lot_size),
        minInvestment: toNum(row.min_investment),
        openDate: row.open_date,
        closeDate: row.close_date,
        listingDate: row.listing_date,
        subscription: row.subscription,
        gmp: row.gmp,
        description: row.description,
      };
    case 'ipoApplications':
      return {
        id: row.id,
        userId: row.user_id,
        ipoId: row.ipo_id,
        company: row.company,
        lots: toNum(row.lots),
        shares: toNum(row.shares),
        bidPrice: toNum(row.bid_price),
        amountBlocked: toNum(row.amount_blocked),
        upiId: row.upi_id,
        status: row.status,
        appliedAt: row.applied_at || row.created_at,
      };
    case 'watchlists':
      return {
        id: row.id,
        userId: row.user_id,
        name: row.name,
        symbols: row.symbols || [],
        createdAt: row.created_at,
      };
    case 'holdings':
      return {
        id: row.id,
        userId: row.user_id,
        symbol: row.symbol,
        companyName: row.company_name,
        quantity: toNum(row.quantity),
        averageBuyPrice: toNum(row.average_buy_price),
        investedValue: toNum(row.invested_value),
        currentPrice: toNum(row.current_price),
        currentValue: toNum(row.current_value),
        unrealizedPnL: toNum(row.unrealized_pnl),
        unrealizedPnLPercent: toNum(row.unrealized_pnl_percent),
        productType: row.product_type || 'CNC',
      };
    case 'positions':
      return {
        id: row.id,
        userId: row.user_id,
        symbol: row.symbol,
        quantity: toNum(row.quantity),
        averagePrice: toNum(row.average_price),
        currentPrice: toNum(row.current_price),
        side: row.side,
        productType: row.product_type || 'MIS',
        unrealizedPnL: toNum(row.unrealized_pnl),
        realizedPnL: toNum(row.realized_pnl),
        status: row.status,
        openedAt: row.opened_at || row.created_at,
        closedAt: row.closed_at || undefined,
      };
    case 'orders':
      return {
        id: row.id,
        userId: row.user_id,
        symbol: row.symbol,
        exchange: row.exchange || 'NSE',
        side: row.side,
        orderType: row.order_type,
        productType: row.product_type,
        quantity: toNum(row.quantity),
        price: toNum(row.price),
        triggerPrice: toNum(row.trigger_price),
        status: row.status,
        statusMessage: row.status_message,
        charges: toNum(row.charges),
        chargesBreakdown: row.charges_breakdown || {},
        isSimulated: row.is_simulated !== false,
        createdAt: row.created_at,
        executedAt: row.executed_at || null,
        cancelledAt: row.cancelled_at || undefined,
      };
    case 'fundTransactions':
      return {
        id: row.id,
        userId: row.user_id,
        type: row.type,
        amount: toNum(row.amount),
        status: row.status || 'SUCCESS',
        paymentMethod: row.payment_method,
        referenceId: row.reference_id,
        description: row.description,
        createdAt: row.created_at,
      };
    case 'alerts':
      return {
        id: row.id,
        userId: row.user_id,
        symbol: row.symbol,
        condition: row.condition,
        targetValue: toNum(row.target_value),
        status: row.status,
        createdAt: row.created_at,
      };
    case 'notifications':
      return {
        id: row.id,
        userId: row.user_id,
        title: row.title,
        message: row.message,
        type: row.type,
        isRead: Boolean(row.is_read),
        createdAt: row.created_at,
      };
    case 'news':
      return {
        id: row.id,
        title: row.title,
        summary: row.summary,
        source: row.source,
        category: row.category,
        timestamp: row.timestamp,
        relatedSymbols: row.related_symbols || [],
      };
    case 'supportTickets':
      return {
        id: row.id,
        userId: row.user_id,
        subject: row.subject,
        category: row.category,
        description: row.description,
        status: row.status,
        response: row.response || undefined,
        createdAt: row.created_at,
        resolvedAt: row.resolved_at || undefined,
      };
    case 'auditLogs':
      return {
        id: row.id,
        userId: row.user_id,
        action: row.action,
        details: row.details,
        ipAddress: row.ip_address,
        status: row.status,
        timestamp: row.created_at,
      };
    default:
      return row;
  }
}

class SupabaseService {
  constructor() {
    this.syncCount = 0;
    this.lastSyncAt = null;
    this.lastError = null;
  }

  async upsertCollection(collection, items) {
    if (!isConfigured() || !Array.isArray(items) || items.length === 0) {
      return { skipped: true, count: 0 };
    }
    const cfg = TABLE_CONFIG[collection];
    if (!cfg) return { skipped: true, count: 0 };

    const rows = items.map(item => toRow(collection, item));
    try {
      const { error } = await supabase
        .from(cfg.table)
        .upsert(rows, { onConflict: cfg.pk });

      if (error) {
        this.lastError = error.message;
        console.warn(`[SUPABASE] Error upserting ${cfg.table}:`, error.message);
        return { error: error.message, count: 0 };
      }

      this.syncCount += rows.length;
      this.lastSyncAt = new Date().toISOString();
      this.lastError = null;
      return { count: rows.length };
    } catch (err) {
      this.lastError = err.message;
      console.warn(`[SUPABASE] Connection error for ${cfg.table}:`, err.message);
      return { error: err.message, count: 0 };
    }
  }

  async syncRecord(collection, item) {
    if (!isConfigured() || !item) return null;
    return this.upsertCollection(collection, [item]);
  }

  async deleteRecord(collection, item) {
    if (!isConfigured() || !item) return null;
    const cfg = TABLE_CONFIG[collection];
    if (!cfg) return null;
    const pkField = cfg.localPk || cfg.pk;
    const pkVal = item[pkField];
    if (!pkVal) return null;

    try {
      const { error } = await supabase.from(cfg.table).delete().eq(cfg.pk, pkVal);
      if (error) {
        this.lastError = error.message;
        console.warn(`[SUPABASE] Error deleting from ${cfg.table}:`, error.message);
      } else {
        this.lastSyncAt = new Date().toISOString();
      }
    } catch (err) {
      this.lastError = err.message;
      console.warn(`[SUPABASE] Delete error for ${cfg.table}:`, err.message);
    }
    return null;
  }

  async syncAll(data) {
    if (!isConfigured() || !data) return {};
    const summary = {};
    for (const collection of COLLECTION_ORDER) {
      const items = data[collection] || [];
      if (items.length > 0) {
        summary[collection] = await this.upsertCollection(collection, items);
      }
    }
    return summary;
  }

  async hydrateDatabase(dbInstance) {
    if (!isConfigured()) return false;
    try {
      // Check if Supabase already has securities/users seeded
      const { data: secRows, error: secErr } = await supabase
        .from('securities')
        .select('*');

      if (secErr) {
        this.lastError = secErr.message;
        console.warn('[SUPABASE] Hydration check failed:', secErr.message);
        return false;
      }

      if (!secRows || secRows.length === 0) {
        console.log('ℹ️ Supabase tables are empty — seeding initial dataset from local database...');
        await this.syncAll(dbInstance.data);
        return true;
      }

      // Load all tables from Supabase into memory & persist local JSON cache
      let hydratedTables = 0;
      for (const collection of COLLECTION_ORDER) {
        const cfg = TABLE_CONFIG[collection];
        const { data: rows, error } = await supabase.from(cfg.table).select('*');
        if (!error && Array.isArray(rows) && rows.length > 0) {
          dbInstance.data[collection] = rows.map(r => fromRow(collection, r));
          hydratedTables++;
        }
      }

      if (hydratedTables > 0) {
        dbInstance.saveLocalOnly();
        this.lastSyncAt = new Date().toISOString();
        this.lastError = null;
        console.log(`✅ Hydrated ${hydratedTables} collections from Supabase PostgreSQL.`);
      }
      return true;
    } catch (err) {
      this.lastError = err.message;
      console.warn('[SUPABASE] Hydration error (using local JSON cache):', err.message);
      return false;
    }
  }

  // Backward-compatible helpers
  async upsert(table, data) {
    if (!isConfigured()) return null;
    try {
      const { data: result, error } = await supabase.from(table).upsert(data).select();
      if (error) return null;
      return result;
    } catch {
      return null;
    }
  }

  async syncOrder(order) {
    return this.syncRecord('orders', order);
  }

  async syncTransaction(txn) {
    return this.syncRecord('fundTransactions', txn);
  }

  async syncFunds(funds) {
    return this.syncRecord('funds', funds);
  }

  async getStatus() {
    if (!isConfigured()) {
      return {
        connected: false,
        configured: false,
        mode: 'LOCAL_JSON',
        message: 'Set SUPABASE_URL and SUPABASE_ANON_KEY (or SUPABASE_SERVICE_ROLE_KEY) in .env to enable cloud persistence.',
      };
    }

    try {
      const { count, error } = await supabase
        .from('securities')
        .select('*', { count: 'exact', head: true });

      if (error) {
        this.lastError = error.message;
        return {
          connected: false,
          configured: true,
          mode: 'LOCAL_FALLBACK',
          hasServiceRole,
          error: error.message,
          syncCount: this.syncCount,
        };
      }

      return {
        connected: true,
        configured: true,
        mode: 'SUPABASE_CLOUD',
        hasServiceRole,
        securitiesCount: count || 0,
        syncActive: true,
        syncCount: this.syncCount,
        lastSyncTimestamp: this.lastSyncAt || new Date().toISOString(),
        message: 'Connected to Supabase PostgreSQL',
      };
    } catch (e) {
      return {
        connected: false,
        configured: true,
        mode: 'LOCAL_FALLBACK',
        error: e.message,
      };
    }
  }
}

module.exports = new SupabaseService();

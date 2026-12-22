-- ============================================================================
-- StockSprint Pro — Complete Supabase Database Schema (All 18 Collections)
-- Run this script in your Supabase SQL Editor (https://supabase.com/dashboard)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Users Table
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY DEFAULT ('usr_' || substr(md5(random()::text), 1, 10)),
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT DEFAULT '',
    password TEXT DEFAULT '',
    role TEXT DEFAULT 'USER' CHECK (role IN ('USER', 'ADMIN', 'SUPER_ADMIN')),
    kyc_status TEXT DEFAULT 'PENDING' CHECK (kyc_status IN ('PENDING', 'IN_REVIEW', 'VERIFIED', 'REJECTED')),
    is_demo BOOLEAN DEFAULT FALSE,
    phone TEXT,
    pan TEXT,
    aadhaar_masked TEXT,
    dob TEXT,
    address TEXT,
    bank_account JSONB,
    nominee JSONB,
    risk_profile TEXT DEFAULT 'GROWTH',
    two_factor_enabled BOOLEAN DEFAULT FALSE,
    theme_preference TEXT DEFAULT 'dark',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Securities Master (NSE/BSE Indian Equities)
CREATE TABLE IF NOT EXISTS securities (
    symbol TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    isin TEXT,
    exchange TEXT DEFAULT 'NSE' CHECK (exchange IN ('NSE', 'BSE', 'MCX')),
    sector TEXT,
    cap TEXT,
    lot_size INT DEFAULT 1,
    price NUMERIC(12, 2) NOT NULL,
    prev_close NUMERIC(12, 2) NOT NULL,
    open NUMERIC(12, 2),
    high NUMERIC(12, 2),
    low NUMERIC(12, 2),
    close NUMERIC(12, 2),
    change NUMERIC(10, 2) DEFAULT 0.00,
    percent_change NUMERIC(6, 2) DEFAULT 0.00,
    volume BIGINT DEFAULT 0,
    value NUMERIC(18, 2) DEFAULT 0.00,
    market_cap NUMERIC(18, 2) DEFAULT 0.00,
    fundamentals JSONB DEFAULT '{}'::jsonb,
    financials JSONB DEFAULT '{}'::jsonb,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. Benchmark Indices
CREATE TABLE IF NOT EXISTS indices (
    symbol TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    value NUMERIC(12, 2) NOT NULL,
    prev_close NUMERIC(12, 2) NOT NULL,
    open NUMERIC(12, 2),
    high NUMERIC(12, 2),
    low NUMERIC(12, 2),
    change NUMERIC(10, 2) DEFAULT 0.00,
    percent_change NUMERIC(6, 2) DEFAULT 0.00,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. User Watchlists
CREATE TABLE IF NOT EXISTS watchlists (
    id TEXT PRIMARY KEY DEFAULT ('wl_' || substr(md5(random()::text), 1, 10)),
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    symbols TEXT[] DEFAULT ARRAY[]::TEXT[],
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 5. User Funds & Margin
CREATE TABLE IF NOT EXISTS funds (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    available_cash NUMERIC(14, 2) DEFAULT 500000.00,
    used_margin NUMERIC(14, 2) DEFAULT 0.00,
    total_simulated_capital NUMERIC(14, 2) DEFAULT 500000.00,
    withdrawable_amount NUMERIC(14, 2) DEFAULT 500000.00,
    pending_deposits NUMERIC(14, 2) DEFAULT 0.00,
    pending_withdrawals NUMERIC(14, 2) DEFAULT 0.00,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. Orders Table
CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY DEFAULT ('ord_' || substr(md5(random()::text), 1, 10)),
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    symbol TEXT NOT NULL REFERENCES securities(symbol),
    exchange TEXT DEFAULT 'NSE',
    side TEXT NOT NULL CHECK (side IN ('BUY', 'SELL')),
    order_type TEXT NOT NULL CHECK (order_type IN ('MARKET', 'LIMIT', 'SL', 'SL_M')),
    product_type TEXT NOT NULL CHECK (product_type IN ('CNC', 'MIS')),
    quantity INT NOT NULL CHECK (quantity > 0),
    price NUMERIC(12, 2) NOT NULL,
    trigger_price NUMERIC(12, 2) DEFAULT 0.00,
    charges NUMERIC(10, 2) DEFAULT 0.00,
    status TEXT NOT NULL DEFAULT 'FILLED' CHECK (status IN ('OPEN', 'FILLED', 'REJECTED', 'CANCELLED')),
    status_message TEXT,
    is_simulated BOOLEAN DEFAULT TRUE,
    charges_breakdown JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    executed_at TIMESTAMP WITH TIME ZONE,
    cancelled_at TIMESTAMP WITH TIME ZONE
);

-- 7. Delivery Holdings (CNC)
CREATE TABLE IF NOT EXISTS holdings (
    id TEXT PRIMARY KEY DEFAULT ('hld_' || substr(md5(random()::text), 1, 10)),
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    symbol TEXT NOT NULL REFERENCES securities(symbol),
    company_name TEXT,
    product_type TEXT DEFAULT 'CNC',
    quantity INT NOT NULL CHECK (quantity >= 0),
    average_buy_price NUMERIC(12, 2) NOT NULL,
    invested_value NUMERIC(14, 2) NOT NULL,
    current_price NUMERIC(12, 2) DEFAULT 0.00,
    current_value NUMERIC(14, 2) DEFAULT 0.00,
    unrealized_pnl NUMERIC(14, 2) DEFAULT 0.00,
    unrealized_pnl_percent NUMERIC(8, 2) DEFAULT 0.00,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, symbol, product_type)
);

-- 8. Intraday Positions (MIS)
CREATE TABLE IF NOT EXISTS positions (
    id TEXT PRIMARY KEY DEFAULT ('pos_' || substr(md5(random()::text), 1, 10)),
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    symbol TEXT NOT NULL REFERENCES securities(symbol),
    side TEXT NOT NULL CHECK (side IN ('BUY', 'SELL')),
    product_type TEXT DEFAULT 'MIS',
    quantity INT NOT NULL,
    average_price NUMERIC(12, 2) NOT NULL,
    current_price NUMERIC(12, 2) DEFAULT 0.00,
    status TEXT DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
    unrealized_pnl NUMERIC(12, 2) DEFAULT 0.00,
    realized_pnl NUMERIC(12, 2) DEFAULT 0.00,
    opened_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    closed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 9. Transaction Ledger
CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY DEFAULT ('txn_' || substr(md5(random()::text), 1, 10)),
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('DEPOSIT', 'WITHDRAWAL', 'BUY_TRADE', 'SELL_TRADE', 'SIP_INSTALLMENT', 'MUTUAL_FUND_SIP', 'IPO_APPLICATION', 'CHARGES')),
    amount NUMERIC(14, 2) NOT NULL,
    status TEXT DEFAULT 'SUCCESS',
    payment_method TEXT,
    reference_id TEXT,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 10. Mutual Funds Master
CREATE TABLE IF NOT EXISTS mutual_funds (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    nav NUMERIC(10, 2) NOT NULL,
    change NUMERIC(10, 2) DEFAULT 0.00,
    returns_1y TEXT,
    returns_3y TEXT,
    returns_5y TEXT,
    aum TEXT,
    expense_ratio TEXT,
    risk TEXT,
    min_sip_amount NUMERIC(10, 2) DEFAULT 500.00,
    min_lumpsum NUMERIC(10, 2) DEFAULT 500.00,
    fund_manager TEXT,
    top_holdings TEXT[] DEFAULT ARRAY[]::TEXT[],
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 11. Mutual Fund SIPs
CREATE TABLE IF NOT EXISTS sips (
    id TEXT PRIMARY KEY DEFAULT ('sip_' || substr(md5(random()::text), 1, 10)),
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    fund_id TEXT REFERENCES mutual_funds(id),
    fund_name TEXT,
    amount NUMERIC(10, 2) NOT NULL,
    frequency TEXT DEFAULT 'Monthly',
    sip_date INT DEFAULT 10,
    status TEXT DEFAULT 'Active',
    installments_paid INT DEFAULT 1,
    total_invested NUMERIC(12, 2) DEFAULT 0.00,
    current_value NUMERIC(12, 2) DEFAULT 0.00,
    next_due_date TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 12. IPO Master & Applications
CREATE TABLE IF NOT EXISTS ipos (
    id TEXT PRIMARY KEY,
    company TEXT NOT NULL,
    symbol TEXT NOT NULL,
    price_band TEXT NOT NULL,
    lot_size INT NOT NULL,
    issue_size TEXT NOT NULL,
    open_date DATE NOT NULL,
    close_date DATE NOT NULL,
    listing_date DATE NOT NULL,
    status TEXT DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UPCOMING', 'CLOSED', 'LISTED')),
    subscription TEXT,
    gmp TEXT,
    min_investment NUMERIC(10, 2) NOT NULL,
    description TEXT
);

CREATE TABLE IF NOT EXISTS ipo_applications (
    id TEXT PRIMARY KEY DEFAULT ('app_' || substr(md5(random()::text), 1, 10)),
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    ipo_id TEXT REFERENCES ipos(id),
    company TEXT,
    lots INT NOT NULL,
    shares INT DEFAULT 0,
    bid_price NUMERIC(12, 2) DEFAULT 0.00,
    upi_id TEXT NOT NULL,
    amount_blocked NUMERIC(12, 2) NOT NULL,
    status TEXT DEFAULT 'Submitted',
    applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 13. Price Alerts
CREATE TABLE IF NOT EXISTS alerts (
    id TEXT PRIMARY KEY DEFAULT ('alt_' || substr(md5(random()::text), 1, 10)),
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    symbol TEXT NOT NULL,
    condition TEXT NOT NULL,
    target_value NUMERIC(12, 2) NOT NULL,
    status TEXT DEFAULT 'ACTIVE',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 14. Notifications
CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY DEFAULT ('notif_' || substr(md5(random()::text), 1, 10)),
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT DEFAULT 'SYSTEM',
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 15. Market News
CREATE TABLE IF NOT EXISTS news (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    summary TEXT,
    source TEXT,
    category TEXT,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    related_symbols TEXT[] DEFAULT ARRAY[]::TEXT[]
);

-- 16. Support Tickets
CREATE TABLE IF NOT EXISTS support_tickets (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    subject TEXT NOT NULL,
    category TEXT DEFAULT 'General Inquiry',
    description TEXT NOT NULL,
    status TEXT DEFAULT 'Open',
    response TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    resolved_at TIMESTAMP WITH TIME ZONE
);

-- 17. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY DEFAULT ('log_' || substr(md5(random()::text), 1, 10)),
    user_id TEXT,
    action TEXT NOT NULL,
    details TEXT,
    ip_address TEXT,
    status TEXT DEFAULT 'SUCCESS',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- If upgrading from an earlier schema, ensure new columns exist
ALTER TABLE users ADD COLUMN IF NOT EXISTS password TEXT DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS aadhaar_masked TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS dob TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS bank_account JSONB;
ALTER TABLE users ADD COLUMN IF NOT EXISTS nominee JSONB;
ALTER TABLE users ADD COLUMN IF NOT EXISTS risk_profile TEXT DEFAULT 'GROWTH';
ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_enabled BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS theme_preference TEXT DEFAULT 'dark';

ALTER TABLE securities ADD COLUMN IF NOT EXISTS isin TEXT;
ALTER TABLE securities ADD COLUMN IF NOT EXISTS lot_size INT DEFAULT 1;

ALTER TABLE funds ADD COLUMN IF NOT EXISTS pending_deposits NUMERIC(14, 2) DEFAULT 0.00;
ALTER TABLE funds ADD COLUMN IF NOT EXISTS pending_withdrawals NUMERIC(14, 2) DEFAULT 0.00;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS status_message TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS is_simulated BOOLEAN DEFAULT TRUE;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS executed_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMP WITH TIME ZONE;

ALTER TABLE holdings ADD COLUMN IF NOT EXISTS product_type TEXT DEFAULT 'CNC';
ALTER TABLE holdings ADD COLUMN IF NOT EXISTS current_price NUMERIC(12, 2) DEFAULT 0.00;
ALTER TABLE holdings ADD COLUMN IF NOT EXISTS current_value NUMERIC(14, 2) DEFAULT 0.00;
ALTER TABLE holdings ADD COLUMN IF NOT EXISTS unrealized_pnl NUMERIC(14, 2) DEFAULT 0.00;
ALTER TABLE holdings ADD COLUMN IF NOT EXISTS unrealized_pnl_percent NUMERIC(8, 2) DEFAULT 0.00;

ALTER TABLE positions ADD COLUMN IF NOT EXISTS product_type TEXT DEFAULT 'MIS';
ALTER TABLE positions ADD COLUMN IF NOT EXISTS current_price NUMERIC(12, 2) DEFAULT 0.00;
ALTER TABLE positions ADD COLUMN IF NOT EXISTS unrealized_pnl NUMERIC(12, 2) DEFAULT 0.00;
ALTER TABLE positions ADD COLUMN IF NOT EXISTS opened_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
ALTER TABLE positions ADD COLUMN IF NOT EXISTS closed_at TIMESTAMP WITH TIME ZONE;

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'SUCCESS';
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_type_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_type_check CHECK (type IN ('DEPOSIT', 'WITHDRAWAL', 'BUY_TRADE', 'SELL_TRADE', 'SIP_INSTALLMENT', 'MUTUAL_FUND_SIP', 'IPO_APPLICATION', 'CHARGES'));

ALTER TABLE ipos DROP CONSTRAINT IF EXISTS ipos_status_check;
ALTER TABLE ipos ADD CONSTRAINT ipos_status_check CHECK (status IN ('OPEN', 'UPCOMING', 'CLOSED', 'LISTED'));

ALTER TABLE mutual_funds ADD COLUMN IF NOT EXISTS change NUMERIC(10, 2) DEFAULT 0.00;
ALTER TABLE mutual_funds ADD COLUMN IF NOT EXISTS risk TEXT;
ALTER TABLE mutual_funds ADD COLUMN IF NOT EXISTS min_lumpsum NUMERIC(10, 2) DEFAULT 500.00;
ALTER TABLE mutual_funds ADD COLUMN IF NOT EXISTS fund_manager TEXT;

ALTER TABLE sips ADD COLUMN IF NOT EXISTS fund_name TEXT;
ALTER TABLE sips ADD COLUMN IF NOT EXISTS frequency TEXT DEFAULT 'Monthly';
ALTER TABLE sips ADD COLUMN IF NOT EXISTS installments_paid INT DEFAULT 1;
ALTER TABLE sips ADD COLUMN IF NOT EXISTS total_invested NUMERIC(12, 2) DEFAULT 0.00;
ALTER TABLE sips ADD COLUMN IF NOT EXISTS current_value NUMERIC(12, 2) DEFAULT 0.00;
ALTER TABLE sips ADD COLUMN IF NOT EXISTS next_due_date TEXT;

ALTER TABLE ipos ADD COLUMN IF NOT EXISTS subscription TEXT;

ALTER TABLE ipo_applications ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE ipo_applications ADD COLUMN IF NOT EXISTS shares INT DEFAULT 0;
ALTER TABLE ipo_applications ADD COLUMN IF NOT EXISTS bid_price NUMERIC(12, 2) DEFAULT 0.00;
ALTER TABLE ipo_applications ADD COLUMN IF NOT EXISTS applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

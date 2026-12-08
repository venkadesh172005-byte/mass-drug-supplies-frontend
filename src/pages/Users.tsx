import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { History, Plus, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import db, { type UserRole } from '../db';

const ROLES: UserRole[] = [
  'Super Admin',
  'Warehouse Manager',
  'Purchase Manager',
  'Inventory Manager',
  'Sales Executive',
  'Accountant',
  'Warehouse Staff',
];

const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  'Super Admin': ['View', 'Add', 'Edit', 'Delete', 'Approve', 'Export', 'Access Reports', 'Manage Users'],
  'Warehouse Manager': ['View', 'Add', 'Edit', 'Approve', 'Export', 'Access Reports'],
  'Purchase Manager': ['View', 'Add', 'Edit', 'Approve PO/Import', 'Export'],
  'Inventory Manager': ['View', 'Add', 'Edit', 'Stock Adjustment', 'Export'],
  'Sales Executive': ['View', 'Add Sales', 'Quotations', 'Print Invoices'],
  Accountant: ['View', 'Payments', 'GST Reports', 'Export', 'Access Reports'],
  'Warehouse Staff': ['View', 'GRN Receive', 'Barcode Scan', 'Cold Chain Log'],
};

function getNowTimestamp() {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

export default function Users() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('Warehouse Manager');
  const [pin, setPin] = useState('');
  const [activeUser, setActiveUser] = useState(() => localStorage.getItem('medledger.active-user') || 'Super Admin');
  const [message, setMessage] = useState('');

  const data = useLiveQuery(async () => {
    const [users, auditLogs] = await Promise.all([db.staffUsers.toArray(), db.auditLogs.toArray()]);
    return { users, auditLogs };
  });

  const addUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await db.staffUsers.add({
      name: name.trim(),
      email: email.trim(),
      role,
      pin: pin.trim() || '1234',
      status: 'active',
      created_at: new Date().toISOString(),
    });
    await db.auditLogs.add({
      user_name: activeUser,
      user_role: 'Super Admin',
      action: 'CREATE_USER',
      module: 'Users & Roles',
      details: `Added staff "${name.trim()}" with role ${role}`,
      timestamp: getNowTimestamp(),
    });
    setName(''); setEmail(''); setPin('');
    setMessage('Staff user added and logged.');
  };

  const switchOperator = async (userName: string, userRole: string) => {
    localStorage.setItem('medledger.active-user', `${userName} (${userRole})`);
    setActiveUser(`${userName} (${userRole})`);
    await db.auditLogs.add({
      user_name: userName,
      user_role: userRole,
      action: 'SWITCH_OPERATOR',
      module: 'Session',
      details: `Active operator switched to ${userName} (${userRole})`,
      timestamp: getNowTimestamp(),
    });
  };

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ACCESS CONTROL &amp; AUDIT TRAIL</span>
          <h2>Users, Roles &amp; Audit Logs</h2>
          <p>Active operator: <b>{activeUser}</b> · Manage role-based permissions and track all system actions.</p>
        </div>
      </div>

      {message && <div className="notice notice-info" style={{ marginBottom: 14 }}>{message}</div>}

      <div className="settings-layout" style={{ marginBottom: 20 }}>
        <section className="card" style={{ padding: 20 }}>
          <div className="card-heading"><div><h3>Add Staff User</h3></div><UserCheck size={18} /></div>
          <form onSubmit={addUser}>
            <div className="form-grid">
              <div className="form-group"><label className="form-label">Full Name *</label><input required className="form-control" value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div className="form-group"><label className="form-label">Email / Username</label><input className="form-control" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
              <div className="form-group">
                <label className="form-label">Role *</label>
                <select className="form-control" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
                  {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Access PIN</label><input type="password" maxLength={8} className="form-control" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="4-digit PIN" /></div>
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 10 }}>
              Permissions: {ROLE_PERMISSIONS[role].join(' · ')}
            </div>
            <div className="form-actions"><button type="submit" className="btn btn-primary"><Plus size={14} /> Add User</button></div>
          </form>
        </section>

        <section className="card" style={{ padding: 20 }}>
          <div className="card-heading"><div><h3>Role Permissions Matrix</h3></div><ShieldCheck size={18} /></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Role</th><th>Allowed Permissions</th></tr></thead>
              <tbody>
                {ROLES.map((r) => (
                  <tr key={r}>
                    <td className="table-primary">{r}</td>
                    <td style={{ fontSize: 11 }}>{ROLE_PERMISSIONS[r].join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div className="card table-card" style={{ marginBottom: 20 }}>
        <div className="card-heading" style={{ padding: '16px 20px 8px' }}><div><h3>Registered Staff</h3></div></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {(data?.users ?? []).map((u) => (
                <tr key={u.id}>
                  <td className="table-primary">{u.name}</td>
                  <td>{u.email || '—'}</td>
                  <td><span className="pill">{u.role}</span></td>
                  <td><span className={`pill ${u.status === 'active' ? 'pill-success' : ''}`}>{u.status}</span></td>
                  <td>
                    <div className="table-actions">
                      <button className="btn btn-outline" style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }} onClick={() => void switchOperator(u.name, u.role)}>Switch Active</button>
                      <button className="icon-button" onClick={() => u.id && void db.staffUsers.delete(u.id)}><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {!(data?.users ?? []).length && <tr><td colSpan={5}><div className="empty-state"><h2>No staff accounts added yet</h2></div></td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card table-card">
        <div className="card-heading" style={{ padding: '16px 20px 8px' }}><div><h3><History size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />System Audit Logs</h3></div></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Timestamp</th><th>User / Role</th><th>Module</th><th>Action</th><th>Details</th></tr></thead>
            <tbody>
              {[...(data?.auditLogs ?? [])].sort((a, b) => (b.id ?? 0) - (a.id ?? 0)).slice(0, 50).map((log) => (
                <tr key={log.id}>
                  <td>{log.timestamp}</td>
                  <td>{log.user_name} ({log.user_role})</td>
                  <td>{log.module}</td>
                  <td><span className="pill">{log.action}</span></td>
                  <td>{log.details}</td>
                </tr>
              ))}
              {!(data?.auditLogs ?? []).length && <tr><td colSpan={5}><div className="empty-state"><p>Audit logs will appear here as actions are performed.</p></div></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

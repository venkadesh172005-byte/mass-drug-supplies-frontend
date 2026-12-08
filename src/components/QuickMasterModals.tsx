import { useState } from 'react';
import db, { type CustomerType } from '../db';
import { validateCustomerForm, validateSupplierForm } from '../validation';

interface QuickCustomerModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (customerId: number) => void;
}

export function QuickCustomerModal({ open, onClose, onSaved }: QuickCustomerModalProps) {
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [customerType, setCustomerType] = useState<CustomerType>('doctor');
  const [phone, setPhone] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('Due on receipt');
  const [creditLimit, setCreditLimit] = useState(0);
  const [openingBalance, setOpeningBalance] = useState(0);
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const reset = () => {
    setName('');
    setBusinessName('');
    setCustomerType('doctor');
    setPhone('');
    setGstNumber('');
    setLicenseNumber('');
    setPaymentTerms('Due on receipt');
    setCreditLimit(0);
    setOpeningBalance(0);
    setAddress('');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateCustomerForm({
      name,
      phone,
      gst_number: gstNumber,
      credit_limit: creditLimit,
      opening_balance: openingBalance,
    });
    if (validationError) {
      setError(validationError);
      return;
    }
    try {
      const id = await db.customers.add({
        name: name.trim(),
        business_name: businessName.trim(),
        customer_type: customerType,
        phone: phone.trim(),
        address: address.trim(),
        gst_number: gstNumber.trim().toUpperCase(),
        license_number: licenseNumber.trim(),
        credit_limit: creditLimit,
        opening_balance: openingBalance,
        payment_terms: paymentTerms,
        status: 'active',
        hidden: false,
      });
      if (typeof id === 'number') onSaved(id);
      reset();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save customer.');
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <div className="modal-header">
          <div>
            <h2>Add customer</h2>
            <p>Add a new customer master and select it automatically.</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">×</button>
        </div>
        {error && <div className="notice notice-error" style={{ marginBottom: 12 }}>{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="form-group"><label className="form-label">Contact person *</label><input required className="form-control" value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Business / Clinic name</label><input className="form-control" value={businessName} onChange={(e) => setBusinessName(e.target.value)} /></div>
            <div className="form-group">
              <label className="form-label">Customer type *</label>
              <select className="form-control" value={customerType} onChange={(e) => setCustomerType(e.target.value as CustomerType)}>
                <option value="doctor">Doctor (Shown in reports)</option>
                <option value="farmer">Farmer (Excluded from reports)</option>
                <option value="pharmacy">Pharmacy / Medical Store</option>
                <option value="hospital">Hospital / Clinic</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="form-group"><label className="form-label">Phone</label><input className="form-control" placeholder="10-digit mobile" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">GSTIN</label><input className="form-control" placeholder="15-char GSTIN" maxLength={15} value={gstNumber} onChange={(e) => setGstNumber(e.target.value.toUpperCase())} /></div>
            <div className="form-group"><label className="form-label">Drug license number</label><input className="form-control" value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} /></div>
            <div className="form-group">
              <label className="form-label">Payment terms</label>
              <select className="form-control" value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)}>
                <option>Due on receipt</option><option>7 days</option><option>15 days</option><option>30 days</option><option>45 days</option>
              </select>
            </div>
            <div className="form-group"><label className="form-label">Credit limit (₹)</label><input type="number" min="0" className="form-control" value={creditLimit} onChange={(e) => setCreditLimit(Number(e.target.value))} /></div>
            <div className="form-group"><label className="form-label">Opening balance (₹)</label><input type="number" className="form-control" value={openingBalance} onChange={(e) => setOpeningBalance(Number(e.target.value))} /></div>
            <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Billing address</label><textarea rows={2} className="form-control" value={address} onChange={(e) => setAddress(e.target.value)} /></div>
          </div>
          <div className="form-actions">
            <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save & select customer</button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface QuickSupplierModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (supplierId: number) => void;
}

export function QuickSupplierModal({ open, onClose, onSaved }: QuickSupplierModalProps) {
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('Due on receipt');
  const [openingBalance, setOpeningBalance] = useState(0);
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const reset = () => {
    setName('');
    setCompanyName('');
    setPhone('');
    setGstNumber('');
    setPaymentTerms('Due on receipt');
    setOpeningBalance(0);
    setAddress('');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateSupplierForm({
      name,
      phone,
      gst_number: gstNumber,
      opening_balance: openingBalance,
    });
    if (validationError) {
      setError(validationError);
      return;
    }
    try {
      const id = await db.suppliers.add({
        name: name.trim(),
        company_name: companyName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        gst_number: gstNumber.trim().toUpperCase(),
        opening_balance: openingBalance,
        payment_terms: paymentTerms,
        status: 'active',
      });
      if (typeof id === 'number') onSaved(id);
      reset();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save supplier.');
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <div className="modal-header">
          <div>
            <h2>Add supplier</h2>
            <p>Add a new supplier master and select it automatically.</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">×</button>
        </div>
        {error && <div className="notice notice-error" style={{ marginBottom: 12 }}>{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="form-group"><label className="form-label">Contact person *</label><input required className="form-control" value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Company name</label><input className="form-control" value={companyName} onChange={(e) => setCompanyName(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Phone</label><input className="form-control" placeholder="10-digit mobile" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">GSTIN</label><input className="form-control" placeholder="15-char GSTIN" maxLength={15} value={gstNumber} onChange={(e) => setGstNumber(e.target.value.toUpperCase())} /></div>
            <div className="form-group">
              <label className="form-label">Payment terms</label>
              <select className="form-control" value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)}>
                <option>Due on receipt</option><option>7 days</option><option>15 days</option><option>30 days</option><option>45 days</option>
              </select>
            </div>
            <div className="form-group"><label className="form-label">Opening balance (₹)</label><input type="number" className="form-control" value={openingBalance} onChange={(e) => setOpeningBalance(Number(e.target.value))} /></div>
            <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Address</label><textarea rows={2} className="form-control" value={address} onChange={(e) => setAddress(e.target.value)} /></div>
          </div>
          <div className="form-actions">
            <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save & select supplier</button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Search,
  Plus,
  RefreshCw,
  Download,
  Upload,
  ArrowUpRight,
  Bell,
  CheckCircle,
  XCircle,
  Printer,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ArrowLeftRight,
  History,
  Sliders,
  Calendar,
  Clock,
  LayoutGrid,
  List,
} from 'lucide-react';
import {
  managementApiService,
  StudentFeeItemSummary,
  FeeItemDetail,
  AcademicYearItem,
  BankAccountItem,
  FeePaymentItem,
} from '../services/api';
import { useManagementAuth } from '../context/ManagementAuthContext';
import '../styles/FeeModules.css';

interface FeeCollectionPageProps {
  onNavigate?: (path: string) => void;
}

export const FeeCollectionPage: React.FC<FeeCollectionPageProps> = () => {
  const { user } = useManagementAuth();
  const currentAdminName = user?.name || user?.jntuNo || 'ADMIN';

  // Academic Years
  const [academicYears, setAcademicYears] = useState<AcademicYearItem[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>('');

  // Student Fee Collection List
  const [students, setStudents] = useState<StudentFeeItemSummary[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [expandedStudents, setExpandedStudents] = useState<Record<string, boolean>>({});

  // Table Row Selection for Bulk Operations
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [isExportingExcel, setIsExportingExcel] = useState<boolean>(false);

  // Pagination & Filtering
  const [search, setSearch] = useState<string>('');
  const [moduleFilter, setModuleFilter] = useState<string>('ALL');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>('ALL');
  const [dueStatusFilter, setDueStatusFilter] = useState<string>('ALL');
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });

  // Responsive View Mode: 'cards' on mobile/tablets, 'table' on desktop
  const [viewMode, setViewMode] = useState<'cards' | 'table'>(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth <= 850 ? 'cards' : 'table';
    }
    return 'table';
  });

  // Table Horizontal Scroll Ref & Control
  const tableResponsiveRef = useRef<HTMLDivElement>(null);
  const scrollTable = (direction: 'left' | 'right') => {
    if (tableResponsiveRef.current) {
      const scrollAmt = direction === 'left' ? -350 : 350;
      tableResponsiveRef.current.scrollBy({ left: scrollAmt, behavior: 'smooth' });
    }
  };

  // Bank Accounts
  const [bankAccounts, setBankAccounts] = useState<BankAccountItem[]>([]);

  // Toast Notification
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Active Modals
  const [showPaymentModal, setShowPaymentModal] = useState<boolean>(false);
  const [paymentTargetStudent, setPaymentTargetStudent] = useState<StudentFeeItemSummary | null>(null);
  const [paymentTargetItem, setPaymentTargetItem] = useState<FeeItemDetail | null>(null);

  const [showReceiptModal, setShowReceiptModal] = useState<boolean>(false);
  const [currentReceiptData, setCurrentReceiptData] = useState<any | null>(null);

  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false);
  const [historyPayments, setHistoryPayments] = useState<FeePaymentItem[]>([]);
  const [historyStudent, setHistoryStudent] = useState<StudentFeeItemSummary | null>(null);

  const [showExtraFeeModal, setShowExtraFeeModal] = useState<boolean>(false);
  const [extraFeeStudent, setExtraFeeStudent] = useState<StudentFeeItemSummary | null>(null);

  const [showPromoteModal, setShowPromoteModal] = useState<boolean>(false);
  const [showBulkImportModal, setShowBulkImportModal] = useState<boolean>(false);
  const [showBulkAdjustModal, setShowBulkAdjustModal] = useState<boolean>(false);
  const [showNotificationModal, setShowNotificationModal] = useState<boolean>(false);
  const [showFineModal, setShowFineModal] = useState<boolean>(false);
  const [fineStudent, setFineStudent] = useState<StudentFeeItemSummary | null>(null);
  const [fineAmount, setFineAmount] = useState<string>('');
  const [fineReason, setFineReason] = useState<string>('');
  const [isSubmittingFine, setIsSubmittingFine] = useState<boolean>(false);

  // Payment Form State
  const [paymentType, setPaymentType] = useState<'FULL' | 'PARTIAL'>('FULL');
  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'CHEQUE' | 'SBI_COLLECT' | 'CASH'>('CASH');
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>('');
  // Method Specific
  const [upiApp, setUpiApp] = useState<string>('PhonePe');
  const [upiReference, setUpiReference] = useState<string>('');
  const [chequeNumber, setChequeNumber] = useState<string>('');
  const [chequeBankName, setChequeBankName] = useState<string>('');
  const [chequeReceivedBy, setChequeReceivedBy] = useState<string>('');
  const [sbiCollectReference, setSbiCollectReference] = useState<string>('');
  const [sbiVerifiedBy, setSbiVerifiedBy] = useState<string>('');
  const [cashReceivedBy, setCashReceivedBy] = useState<string>('');

  // Extra Fee Form State
  const [extraFeeForm, setExtraFeeForm] = useState({
    feeType: 'Hostel Maintenance & Amenity Fee',
    customFeeType: '',
    module: 'HOSTEL',
    amount: '',
    isBiometricAttendance: false,
    startDate: '',
    endDate: '',
    workingDays: '30',
    dailyRate: '150',
    markAsPaid: false,
    paymentMethod: 'UPI' as 'UPI' | 'CHEQUE' | 'SBI_COLLECT',
    bankAccountId: '',
    upiApp: 'PhonePe',
    upiReference: '',
    chequeNumber: '',
    chequeBankName: '',
    sbiCollectReference: '',
  });

  // Promote Form State
  const [targetAcademicYearId, setTargetAcademicYearId] = useState<string>('');
  const [promotionType, setPromotionType] = useState<'SEMESTER' | 'ACADEMIC_YEAR'>('ACADEMIC_YEAR');

  // Bulk Adjust State
  const [bulkAdjustForm, setBulkAdjustForm] = useState({
    adjustmentType: 'DISCOUNT',
    amount: '',
    reason: '',
  });

  // Excel Import State
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [importErrors, setImportErrors] = useState<Array<{ row: number; error: string }>>([]);
  const [importSummary, setImportSummary] = useState<any | null>(null);

  // Notification Message
  const [notificationMessage, setNotificationMessage] = useState<string>('');

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // 1. Load Academic Years
  const loadAcademicYears = useCallback(async () => {
    try {
      const res = await managementApiService.getAcademicYears();
      if (res.success) {
        setAcademicYears(res.academicYears);
        const current = res.academicYears.find((y) => y.isCurrent) || res.academicYears[0];
        if (current && !selectedYearId) {
          setSelectedYearId(current.id);
        }
      }
    } catch (err) {
      console.error('Failed to load academic years:', err);
    }
  }, [selectedYearId]);

  // 2. Load Bank Accounts
  const loadBankAccounts = useCallback(async () => {
    try {
      const res = await managementApiService.getBankAccounts();
      if (res.success) {
        setBankAccounts(res.bankAccounts);
        const firstActive = res.bankAccounts.find((a) => a.status === 'ACTIVE');
        if (firstActive && !selectedBankAccountId) {
          setSelectedBankAccountId(firstActive.id);
        }
      }
    } catch (err) {
      console.error('Failed to load bank accounts:', err);
    }
  }, [selectedBankAccountId]);

  // 3. Load Student Fee Collection Data
  const loadStudentFees = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await managementApiService.getStudentsWithFees({
        academicYearId: selectedYearId || undefined,
        search,
        module: moduleFilter,
        paymentStatus: paymentStatusFilter,
        dueStatus: dueStatusFilter,
        page: pagination.page,
        limit: pagination.limit,
      });

      if (res.success) {
        setStudents(res.students);
        if (!selectedYearId && res.academicYear?.id) {
          setSelectedYearId(res.academicYear.id);
        }
        setPagination({
          page: res.pagination.page,
          limit: res.pagination.limit,
          total: res.pagination.total,
          totalPages: res.pagination.totalPages,
        });
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to load fee collection data', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [selectedYearId, search, moduleFilter, paymentStatusFilter, dueStatusFilter, pagination.page, pagination.limit]);

  // Reset pagination to page 1 whenever search or filters change
  useEffect(() => {
    setPagination((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
    setSelectedStudentIds([]);
  }, [search, moduleFilter, paymentStatusFilter, dueStatusFilter, selectedYearId]);

  useEffect(() => {
    loadAcademicYears();
    loadBankAccounts();
  }, [loadAcademicYears, loadBankAccounts]);

  useEffect(() => {
    loadStudentFees();
  }, [loadStudentFees]);

  // Ensure table starts from the beginning (scrollLeft = 0) whenever students change
  useEffect(() => {
    if (tableResponsiveRef.current) {
      tableResponsiveRef.current.scrollLeft = 0;
    }
  }, [students, selectedYearId]);

  const loadStudentFeesRef = useRef(loadStudentFees);
  useEffect(() => {
    loadStudentFeesRef.current = loadStudentFees;
  }, [loadStudentFees]);

  // Realtime subscription via SSE using authenticated managementApiService
  useEffect(() => {
    const unsubscribe = managementApiService.subscribeToEvents((event) => {
      if (
        event?.type === 'FEE_PAYMENT_RECORDED' ||
        event?.type === 'FEE_STRUCTURE_CREATED' ||
        event?.type === 'FEE_UPDATED' ||
        event?.type === 'fee_event'
      ) {
        loadStudentFeesRef.current();
      }
    });
    return () => unsubscribe();
  }, []);

  // Toggle row expansion
  const toggleExpand = (studentId: string) => {
    setExpandedStudents((prev) => ({
      ...prev,
      [studentId]: !prev[studentId],
    }));
  };

  // Open Payment Modal
  const handleOpenPayment = (student: StudentFeeItemSummary, item?: FeeItemDetail) => {
    setPaymentTargetStudent(student);
    setPaymentTargetItem(item || null);
    const payable = item ? item.dueAmount : student.dueAmount;
    setPaymentType('FULL');
    setPaymentAmount(payable.toString());
    setPaymentMethod('CASH');
    setUpiReference('');
    setChequeNumber('');
    setChequeBankName('');
    setChequeReceivedBy(currentAdminName);
    setSbiCollectReference('');
    setSbiVerifiedBy(currentAdminName);
    setCashReceivedBy(currentAdminName);

    const activeBank = bankAccounts.find((b) => b.status === 'ACTIVE') || bankAccounts[0];
    if (activeBank && (!selectedBankAccountId || !bankAccounts.some((b) => b.id === selectedBankAccountId))) {
      setSelectedBankAccountId(activeBank.id);
    }

    setShowPaymentModal(true);
  };

  // Submit Payment
  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTargetStudent) return;

    try {
      const amt = parseFloat(paymentAmount);
      if (isNaN(amt) || amt <= 0) {
        showToast('Payment amount must be greater than zero.', 'error');
        return;
      }

      const res = await managementApiService.recordPayment({
        studentId: paymentTargetStudent.student.id,
        academicYearId: paymentTargetStudent.academicYear?.id || selectedYearId,
        feeItemId: paymentTargetItem?.id,
        amount: amt,
        paymentMethod,
        bankAccountId: paymentMethod === 'CASH' ? (selectedBankAccountId || undefined) : selectedBankAccountId,
        cashReceivedBy: paymentMethod === 'CASH' ? cashReceivedBy : undefined,
        upiApp: paymentMethod === 'UPI' ? upiApp : undefined,
        upiReference: paymentMethod === 'UPI' ? upiReference : undefined,
        chequeNumber: paymentMethod === 'CHEQUE' ? chequeNumber : undefined,
        bankName: paymentMethod === 'CHEQUE' ? chequeBankName : undefined,
        receivedBy: paymentMethod === 'CHEQUE' ? chequeReceivedBy : undefined,
        sbiCollectReference: paymentMethod === 'SBI_COLLECT' ? sbiCollectReference : undefined,
        verifiedBy: paymentMethod === 'SBI_COLLECT' ? sbiVerifiedBy : undefined,
      });

      if (res.success) {
        setShowPaymentModal(false);
        showToast(res.message || 'Payment recorded successfully.');
        // Show receipt
        setCurrentReceiptData(res.receiptDetails);
        setShowReceiptModal(true);
        loadStudentFees();
      }
    } catch (err: any) {
      showToast(err.message || 'Payment processing failed.', 'error');
    }
  };

  // Open Payment History Modal
  const handleOpenHistory = async (student: StudentFeeItemSummary) => {
    try {
      const res = await managementApiService.getStudentPaymentHistory(student.student.id, selectedYearId);
      if (res.success) {
        setHistoryStudent(student);
        setHistoryPayments(res.payments);
        setShowHistoryModal(true);
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to retrieve payment history', 'error');
    }
  };

  // Process Refund
  const handleProcessRefund = async (feeItemId: string) => {
    const amtStr = prompt('Enter refund amount (INR):');
    if (!amtStr) return;
    const amt = parseFloat(amtStr);
    if (isNaN(amt) || amt <= 0) {
      showToast('Please enter a valid refund amount.', 'error');
      return;
    }
    const reason = prompt('Enter authorized refund reason:') || '';
    if (!reason.trim()) {
      showToast('Refund reason is required.', 'error');
      return;
    }

    try {
      await managementApiService.processRefund({
        feeItemId,
        amount: amt,
        reason,
      });
      showToast('Refund processed successfully.');
      loadStudentFees();
      if (historyStudent) handleOpenHistory(historyStudent);
    } catch (err: any) {
      showToast(err.message || 'Failed to process refund', 'error');
    }
  };

  // Open Bulk Extra Fee Modal
  const handleOpenBulkExtraFee = () => {
    setExtraFeeStudent(null);
    if (selectedStudentIds.length === 0 && students.length > 0) {
      setSelectedStudentIds(students.map((s) => s.student.id));
      showToast(`Selected all ${students.length} students on this page.`);
    }
    setExtraFeeForm({
      feeType: 'Hostel Maintenance & Amenity Fee',
      customFeeType: '',
      module: 'HOSTEL',
      amount: '',
      isBiometricAttendance: false,
      startDate: '',
      endDate: '',
      workingDays: '30',
      dailyRate: '150',
      markAsPaid: false,
      paymentMethod: 'UPI',
      bankAccountId: bankAccounts[0]?.id || '',
      upiApp: 'PhonePe',
      upiReference: '',
      chequeNumber: '',
      chequeBankName: '',
      sbiCollectReference: '',
    });
    setShowExtraFeeModal(true);
  };

  // Add Extra Fee (Single or Multiple Students)
  const handleAddExtraFee = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const finalFeeType =
        extraFeeForm.feeType === 'CUSTOM'
          ? extraFeeForm.customFeeType.trim() || 'Custom Extra Fee'
          : extraFeeForm.feeType;

      const targetIds = extraFeeStudent
        ? [extraFeeStudent.student.id]
        : selectedStudentIds.length > 0
        ? selectedStudentIds
        : students.map((s) => s.student.id);

      if (targetIds.length === 0) {
        showToast('Please select at least one student.', 'error');
        return;
      }

      const res = await managementApiService.addExtraFee({
        studentIds: targetIds,
        academicYearId: selectedYearId,
        feeType: finalFeeType,
        module: extraFeeForm.module as any,
        amount: extraFeeForm.isBiometricAttendance ? undefined : parseFloat(extraFeeForm.amount),
        isBiometricAttendance: extraFeeForm.isBiometricAttendance,
        startDate: extraFeeForm.startDate,
        endDate: extraFeeForm.endDate,
        workingDays: parseInt(extraFeeForm.workingDays, 10),
        dailyRate: parseFloat(extraFeeForm.dailyRate),
        markAsPaid: extraFeeForm.markAsPaid,
        paymentMethod: extraFeeForm.markAsPaid ? extraFeeForm.paymentMethod : undefined,
        bankAccountId: extraFeeForm.markAsPaid ? (extraFeeForm.bankAccountId || bankAccounts[0]?.id) : undefined,
        upiApp: extraFeeForm.upiApp,
        upiReference: extraFeeForm.upiReference,
        chequeNumber: extraFeeForm.chequeNumber,
        bankName: extraFeeForm.chequeBankName,
        sbiCollectReference: extraFeeForm.sbiCollectReference,
      });

      showToast(res.message || 'Extra fee processed successfully.');
      setShowExtraFeeModal(false);
      setSelectedStudentIds([]);
      setExtraFeeStudent(null);
      loadStudentFees();
    } catch (err: any) {
      showToast(err.message || 'Failed to add extra fee', 'error');
    }
  };

  // Promote Students
  const handlePromoteStudents = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const studentIds = selectedStudentIds.length > 0 ? selectedStudentIds : ['ALL'];
      const res = await managementApiService.promoteStudents({
        studentIds,
        currentAcademicYearId: selectedYearId,
        targetAcademicYearId: targetAcademicYearId || selectedYearId,
        promotionType,
      });
      showToast(res.message || 'Promotion completed successfully.');
      setShowPromoteModal(false);
      setSelectedStudentIds([]);
      loadStudentFees();
    } catch (err: any) {
      showToast(err.message || 'Promotion failed.', 'error');
    }
  };

  // Charge Monthly Fees (₹6,000 default on 1st of month for hostel residents)
  const handleChargeMonthlyFees = async () => {
    try {
      const res = await managementApiService.chargeMonthlyFees();
      showToast(res.message || 'Monthly hostel fees billed successfully.');
      loadStudentFees();
    } catch (err: any) {
      showToast(err.message || 'Failed to charge monthly fees.', 'error');
    }
  };

  // Sync Fees
  const handleSyncFees = async () => {
    if (!selectedYearId) return;
    try {
      const res = await managementApiService.syncFeeItems(selectedYearId);
      showToast(res.message || 'Fee items synchronized.');
      loadStudentFees();
    } catch (err: any) {
      showToast(err.message || 'Fee synchronization failed', 'error');
    }
  };

  // Send Notifications
  const handleSendNotifications = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await managementApiService.sendFeeDueNotifications({
        academicYearId: selectedYearId,
        customMessage: notificationMessage || undefined,
      });
      showToast(res.message || 'Notifications dispatched.');
      setShowNotificationModal(false);
    } catch (err: any) {
      showToast(err.message || 'Failed to send notifications', 'error');
    }
  };

  // Send 25th Monthly Reminders
  const handleSendMonthlyReminders = async () => {
    try {
      const res = await managementApiService.sendMonthlyReminders();
      showToast(res.message || `Monthly reminders dispatched for ${res.billingPeriod}.`);
    } catch (err: any) {
      showToast(err.message || 'Failed to send monthly reminders', 'error');
    }
  };

  // Open Fine Modal
  const handleOpenFine = (student: StudentFeeItemSummary) => {
    setFineStudent(student);
    setFineAmount('');
    setFineReason('');
    setShowFineModal(true);
  };

  // Submit Fine
  const handleSubmitFine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fineStudent) return;
    const amt = parseFloat(fineAmount);
    if (isNaN(amt) || amt <= 0) {
      showToast('Fine amount must be greater than zero.', 'error');
      return;
    }
    if (!fineReason.trim()) {
      showToast('Reason is required.', 'error');
      return;
    }
    try {
      setIsSubmittingFine(true);
      const res = await managementApiService.addFine({
        studentId: fineStudent.student.id,
        academicYearId: selectedYearId,
        amount: amt,
        reason: fineReason.trim(),
        module: 'HOSTEL',
      });
      showToast(res.message || 'Fine added successfully.');
      setShowFineModal(false);
      loadStudentFees();
    } catch (err: any) {
      showToast(err.message || 'Failed to add fine.', 'error');
    } finally {
      setIsSubmittingFine(false);
    }
  };

  // Bulk Adjustment
  const handleBulkAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const amt = parseFloat(bulkAdjustForm.amount);
      if (isNaN(amt) || amt <= 0) {
        showToast('Amount must be greater than zero.', 'error');
        return;
      }
      const targetStudents = selectedStudentIds.length > 0
        ? students.filter((s) => selectedStudentIds.includes(s.student.id))
        : students;
      const targetItemIds = targetStudents.flatMap((s) => s.items.map((it) => it.id));
      if (targetItemIds.length === 0) {
        showToast('No fee items available to adjust.', 'error');
        return;
      }
      const res = await managementApiService.bulkFeeAdjustment({
        feeItemIds: targetItemIds,
        adjustmentType: bulkAdjustForm.adjustmentType as any,
        amount: amt,
        reason: bulkAdjustForm.reason,
      });
      showToast(res.message || 'Bulk adjustment applied.');
      setShowBulkAdjustModal(false);
      setSelectedStudentIds([]);
      loadStudentFees();
    } catch (err: any) {
      showToast(err.message || 'Bulk adjustment failed', 'error');
    }
  };

  // Excel Export Handler (Authenticated Blob Download)
  const handleExportExcel = async () => {
    try {
      setIsExportingExcel(true);
      const blob = await managementApiService.exportFeeExcel(selectedYearId);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const curYear = academicYears.find((y) => y.id === selectedYearId);
      const yearLabel = curYear ? curYear.code.replace(/\s+/g, '_') : 'all_years';
      a.download = `fee_collection_${yearLabel}_${Date.now()}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast('Fee collection Excel spreadsheet exported successfully.');
    } catch (err: any) {
      showToast(err.message || 'Failed to export fee collection Excel.', 'error');
    } finally {
      setIsExportingExcel(false);
    }
  };

  // Bulk Excel Import
  const handleImportExcel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!excelFile) {
      showToast('Please select an Excel file to upload.', 'error');
      return;
    }
    try {
      const res = await managementApiService.importFeeExcel(excelFile);
      setImportSummary(res);
      setImportErrors(res.errors || []);
      if (res.successRows > 0) {
        showToast(`Imported ${res.successRows} fee items successfully.`);
        loadStudentFees();
      }
    } catch (err: any) {
      showToast(err.message || 'Excel import failed', 'error');
    }
  };

  return (
    <div className="fee-module-container">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            bottom: '2rem',
            right: '2rem',
            backgroundColor: toastMessage.type === 'success' ? '#059669' : '#e11d48',
            color: '#ffffff',
            padding: '0.75rem 1.25rem',
            borderRadius: '8px',
            boxShadow: '0 10px 15px -3px rgba(0,0,0,0.2)',
            zIndex: 9999,
            fontSize: '0.875rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          {toastMessage.type === 'success' ? <CheckCircle size={18} /> : <XCircle size={18} />}
          {toastMessage.text}
        </div>
      )}

      {/* Header */}
      <div className="fee-header-section">
        <div className="fee-header-title-group">
          <h1>Fee Management / Fee Collection</h1>
          <p className="fee-header-subtitle">
            Manage student fees, apply filters, add fines, and promote students efficiently.
          </p>
        </div>

        <div className="fee-header-actions">
          <button
            type="button"
            className="fee-btn-secondary"
            onClick={loadStudentFees}
            title="Refresh fee collection table"
          >
            <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* Academic Year Selector Pills */}
      {academicYears.length > 0 && (
        <div className="fee-academic-year-bar">
          <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#475569', display: 'flex', alignItems: 'center', gap: '0.35rem', whiteSpace: 'nowrap' }}>
            <Calendar size={14} />
            Academic Year:
          </span>
          {academicYears.map((yr) => (
            <button
              key={yr.id}
              type="button"
              className={`fee-year-pill-btn ${selectedYearId === yr.id ? 'active' : ''}`}
              onClick={() => setSelectedYearId(yr.id)}
            >
              {yr.code} {yr.isCurrent ? '★ Current' : ''}
            </button>
          ))}
        </div>
      )}

      {/* Operations Toolbar */}
      <div className="fee-toolbar-container">
        <div className="fee-toolbar-filters-row">
          <div className="fee-search-input-wrapper">
            <Search size={16} className="fee-search-icon" />
            <input
              type="text"
              placeholder="Search student by name, roll no, email..."
              className="fee-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="fee-select-filter"
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
          >
            <option value="ALL">All Modules</option>
            <option value="HOSTEL">Hostel Fees</option>
            <option value="COLLEGE">College Fees</option>
          </select>

          <select
            className="fee-select-filter"
            value={paymentStatusFilter}
            onChange={(e) => setPaymentStatusFilter(e.target.value)}
          >
            <option value="ALL">All Payment Status</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIAL">Partial</option>
            <option value="PAID">Paid</option>
            <option value="OVERPAID">Overpaid</option>
          </select>

          <select
            className="fee-select-filter"
            value={dueStatusFilter}
            onChange={(e) => setDueStatusFilter(e.target.value)}
          >
            <option value="ALL">All Dues Status</option>
            <option value="DUES_ONLY">Students with Dues</option>
            <option value="PAID_ONLY">Fully Paid Only</option>
          </select>
        </div>

        <div className="fee-toolbar-actions-row">
          <div className="fee-toolbar-action-group">
            <button
              type="button"
              className="fee-btn-secondary"
              onClick={handleChargeMonthlyFees}
              title="Charge ₹6,000 monthly hostel fee to all residents for current month"
            >
              <Calendar size={14} />
              Charge Monthly Dues (₹6,000)
            </button>

            <button
              type="button"
              className="fee-btn-secondary"
              onClick={handleSyncFees}
              title="Synchronize student fee items with academic year structures"
            >
              <RefreshCw size={14} />
              Sync Fees
            </button>

            <button
              type="button"
              className="fee-btn-secondary"
              onClick={() => setShowPromoteModal(true)}
              title="Promote students semester or academic year"
            >
              <ArrowUpRight size={14} />
              Promote
            </button>

            <button
              type="button"
              className="fee-btn-secondary"
              onClick={() => setShowNotificationModal(true)}
              title="Send notifications to students with dues"
            >
              <Bell size={14} />
              Send Notification
            </button>

            <button
              type="button"
              className="fee-btn-secondary"
              onClick={handleSendMonthlyReminders}
              title="Send 25th-of-month reminders for upcoming month's fee"
            >
              <Clock size={14} />
              Send 25th Reminders
            </button>

            <button
              type="button"
              className="fee-btn-secondary"
              onClick={() => setShowBulkAdjustModal(true)}
              title="Apply bulk fine or discount"
            >
              <Sliders size={14} />
              Bulk Adjust
            </button>
          </div>

          <div className="fee-toolbar-action-group">
            <button
              type="button"
              className="fee-btn-secondary"
              onClick={handleExportExcel}
              disabled={isExportingExcel}
              title="Download Excel spreadsheet"
            >
              <Download size={14} className={isExportingExcel ? 'animate-spin' : ''} />
              {isExportingExcel ? 'Exporting...' : 'Export Excel'}
            </button>

            <button
              type="button"
              className="fee-btn-secondary"
              onClick={() => {
                setExcelFile(null);
                setImportErrors([]);
                setImportSummary(null);
                setShowBulkImportModal(true);
              }}
              title="Upload Excel dues file"
            >
              <Upload size={14} />
              Import Excel
            </button>
          </div>
        </div>
      </div>

      {/* Bulk Selection Notification & Action Bar */}
      {selectedStudentIds.length > 0 && (
        <div
          style={{
            backgroundColor: '#ECFDF5',
            border: '1.5px solid #A7F3D0',
            borderRadius: '10px',
            padding: '0.75rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '1rem',
            flexWrap: 'wrap',
            gap: '0.75rem',
            boxShadow: '0 2px 4px rgba(16, 185, 129, 0.08)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <span
              style={{
                backgroundColor: '#10B981',
                color: '#FFFFFF',
                fontWeight: 800,
                fontSize: '0.8rem',
                padding: '0.2rem 0.6rem',
                borderRadius: '9999px',
              }}
            >
              {selectedStudentIds.length}
            </span>
            <span style={{ fontWeight: 700, color: '#065F46', fontSize: '0.9rem' }}>
              student(s) selected across current view
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="fee-btn-primary"
              style={{ backgroundColor: '#059669', borderColor: '#059669', padding: '0.45rem 1rem', fontSize: '0.85rem' }}
              onClick={handleOpenBulkExtraFee}
              title="Add extra fee to all selected students"
            >
              <Plus size={15} />
              Add Extra Fee ({selectedStudentIds.length})
            </button>

            {selectedStudentIds.length < students.length && (
              <button
                type="button"
                className="fee-btn-secondary"
                style={{ padding: '0.45rem 0.85rem', fontSize: '0.825rem' }}
                onClick={() => setSelectedStudentIds(students.map((s) => s.student.id))}
                title="Select all students on current page with a single click"
              >
                Select All ({students.length})
              </button>
            )}

            <button
              type="button"
              className="fee-btn-secondary"
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.825rem', color: '#64748B' }}
              onClick={() => setSelectedStudentIds([])}
              title="Clear current selection"
            >
              Clear Selection
            </button>
          </div>
        </div>
      )}

      {/* Main Student Fee Table */}
      <div className="fee-table-card">
        <div className="fee-table-card-header">
          <div className="fee-table-card-title">
            <span className="fee-table-dot"></span>
            <strong>Student Fee Ledger</strong>
            <span className="fee-table-count">({pagination.total || students.length} students)</span>
          </div>

          <div className="fee-table-header-controls">
            {/* View Mode Toggle: Cards (Mobile/Responsive) vs Table (Desktop) */}
            <div className="fee-view-toggle" role="group" aria-label="Display View Mode">
              <button
                type="button"
                className={`fee-view-btn ${viewMode === 'cards' ? 'active' : ''}`}
                onClick={() => setViewMode('cards')}
                title="Cards view (recommended for mobile & tablet devices)"
              >
                <LayoutGrid size={14} />
                <span>Cards</span>
              </button>
              <button
                type="button"
                className={`fee-view-btn ${viewMode === 'table' ? 'active' : ''}`}
                onClick={() => setViewMode('table')}
                title="Table view (full spreadsheet ledger)"
              >
                <List size={14} />
                <span>Table</span>
              </button>
            </div>

            {viewMode === 'table' && (
              <div className="fee-table-scroll-controls">
                <span className="fee-scroll-hint">
                  <ArrowLeftRight size={13} />
                  Scroll Table
                </span>
                <button
                  type="button"
                  className="fee-scroll-nav-btn"
                  onClick={() => scrollTable('left')}
                  title="Scroll table left"
                >
                  <ChevronLeft size={16} />
                  Left
                </button>
                <button
                  type="button"
                  className="fee-scroll-nav-btn"
                  onClick={() => scrollTable('right')}
                  title="Scroll table right"
                >
                  Right
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        </div>

        {viewMode === 'cards' ? (
          <div className="fee-mobile-cards-container">
            {students.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3.5rem 1rem', color: '#64748b' }}>
                {isLoading ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                    <RefreshCw size={24} className="animate-spin" style={{ color: '#2563eb' }} />
                    <span>Loading authoritative student fees from database...</span>
                  </div>
                ) : (
                  'No student records found.'
                )}
              </div>
            ) : (
              students.map((st) => {
                const isExpanded = !!expandedStudents[st.student.id];
                const isSelected = selectedStudentIds.includes(st.student.id);

                return (
                  <div
                    key={st.student.id}
                    className={`fee-student-card ${isSelected ? 'card-selected' : ''}`}
                  >
                    {/* Card Top: Checkbox, Name, Room/Block, Status Badge */}
                    <div className="fee-card-top">
                      <div className="fee-card-identity">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {
                            setSelectedStudentIds((prev) =>
                              prev.includes(st.student.id)
                                ? prev.filter((id) => id !== st.student.id)
                                : [...prev, st.student.id]
                            );
                          }}
                          className="fee-card-checkbox"
                          title="Select student"
                        />
                        <div>
                          <h4 className="fee-card-name">{st.student.name}</h4>
                          <div className="fee-card-meta">
                            <span className="fee-meta-jntu">{st.student.jntuNo}</span>
                            <span className="fee-meta-sep">•</span>
                            <span className="fee-meta-room">{st.student.blockName || 'Main'} / {st.student.roomNumber || '—'}</span>
                            <span className="fee-card-year-pill">{st.academicYear.code}</span>
                          </div>
                          {st.hasActiveDetention && (
                            <span className="fee-detention-badge">
                              DETENTION: {st.detentionDetails?.detainedYearOfStudy}
                            </span>
                          )}
                        </div>
                      </div>

                      <span
                        className={`fee-badge ${
                          st.overallStatus === 'PAID'
                            ? 'badge-paid'
                            : st.overallStatus === 'PARTIAL'
                            ? 'badge-partial'
                            : st.overallStatus === 'OVERPAID'
                            ? 'badge-overpaid'
                            : st.overallStatus === 'NO_FEE'
                            ? 'badge-neutral'
                            : 'badge-unpaid'
                        }`}
                      >
                        {st.overallStatus === 'NO_FEE' ? 'No fee applicable' : st.overallStatus}
                      </span>
                    </div>

                    {/* Card Middle: Primary Financial Metrics Grid */}
                    <div className="fee-card-metrics-grid">
                      <div className="fee-metric-box">
                        <span className="fee-metric-label">Total Fee</span>
                        <span className="fee-metric-val">₹{st.totalFee.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="fee-metric-box">
                        <span className="fee-metric-label">Paid</span>
                        <span className="fee-metric-val val-paid">₹{st.paidAmount.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="fee-metric-box val-due-box">
                        <span className="fee-metric-label">Due</span>
                        <span className={`fee-metric-val ${st.dueAmount > 0 ? 'text-due-positive' : 'text-due-zero'}`}>
                          ₹{st.dueAmount.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>

                    {/* Secondary metrics (excess / refund if > 0) */}
                    {(st.excessPaid > 0 || st.refundedAmount > 0) && (
                      <div className="fee-card-extra-metrics">
                        {st.excessPaid > 0 && (
                          <span>Excess Paid: <strong>₹{st.excessPaid.toLocaleString('en-IN')}</strong></span>
                        )}
                        {st.refundedAmount > 0 && (
                          <span>Refunded: <strong>₹{st.refundedAmount.toLocaleString('en-IN')}</strong></span>
                        )}
                      </div>
                    )}

                    {/* Paid % Progress Bar */}
                    <div className="fee-card-progress">
                      <div className="fee-card-progress-bar">
                        <div
                          className="fee-card-progress-fill"
                          style={{
                            width: `${st.overallStatus === 'NO_FEE' ? 0 : Math.min(100, Math.max(0, st.paidPercent))}%`,
                            backgroundColor: st.overallStatus === 'NO_FEE' ? '#94a3b8' : st.paidPercent === 100 ? '#059669' : '#3b82f6',
                          }}
                        />
                      </div>
                      <span className="fee-card-progress-label">
                        {st.overallStatus === 'NO_FEE' ? 'No fee applicable' : `${st.paidPercent}% Paid`}
                      </span>
                    </div>

                    {/* Actions & Expand Toggle */}
                    <div className="fee-card-actions-bar">
                      <div className="fee-card-action-btns">
                        {st.dueAmount > 0 && (
                          <button
                            type="button"
                            className="fee-btn-pay"
                            onClick={() => handleOpenPayment(st)}
                          >
                            Pay
                          </button>
                        )}
                        <button
                          type="button"
                          className="fee-btn-action-secondary"
                          onClick={() => handleOpenHistory(st)}
                          title="View Payment Details & History"
                        >
                          <History size={13} />
                          History
                        </button>
                        <button
                          type="button"
                          className="fee-btn-action-outline"
                          onClick={() => handleOpenFine(st)}
                          title="Add Fine"
                        >
                          + Fine
                        </button>
                        <button
                          type="button"
                          className="fee-btn-action-outline"
                          onClick={() => {
                            setExtraFeeStudent(st);
                            setExtraFeeForm({
                              feeType: 'Annual Hostel Mess & Dining Charges',
                              customFeeType: '',
                              module: 'HOSTEL',
                              amount: '',
                              isBiometricAttendance: false,
                              startDate: '',
                              endDate: '',
                              workingDays: '30',
                              dailyRate: '150',
                              markAsPaid: false,
                              paymentMethod: 'UPI',
                              bankAccountId: bankAccounts[0]?.id || '',
                              upiApp: 'PhonePe',
                              upiReference: '',
                              chequeNumber: '',
                              chequeBankName: '',
                              sbiCollectReference: '',
                            });
                            setShowExtraFeeModal(true);
                          }}
                          title="Add Extra Fee"
                        >
                          <Plus size={13} />
                          Extra
                        </button>
                      </div>

                      <button
                        type="button"
                        className="fee-card-breakdown-toggle"
                        onClick={() => toggleExpand(st.student.id)}
                        title={isExpanded ? 'Hide itemized fee breakdown' : 'View itemized fee breakdown'}
                      >
                        <span>{isExpanded ? 'Hide Details' : 'Fee Breakdown'}</span>
                        <span className="fee-breakdown-pill">({st.items.length})</span>
                        {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                    </div>

                    {/* Expanded Itemized Breakdown on Mobile Card */}
                    {isExpanded && (
                      <div className="fee-card-breakdown-section">
                        <h5 className="fee-card-breakdown-heading">Itemized Fee Details</h5>
                        <div className="fee-card-items-list">
                          {st.items.map((item) => (
                            <div key={item.id} className="fee-card-item-row">
                              <div className="fee-card-item-info">
                                <div className="fee-card-item-title">
                                  <strong>{item.feeType}</strong>
                                  {item.isExtraFee && <span className="fee-extra-tag">EXTRA</span>}
                                  <span className="fee-module-pill">{item.module}</span>
                                </div>
                                <div className="fee-card-item-amounts">
                                  <span>Total: ₹{item.totalFee.toLocaleString('en-IN')}</span>
                                  <span className="val-paid">Paid: ₹{item.paidAmount.toLocaleString('en-IN')}</span>
                                  <span className={item.dueAmount > 0 ? 'text-due-positive' : 'text-due-zero'}>
                                    Due: ₹{item.dueAmount.toLocaleString('en-IN')}
                                  </span>
                                </div>
                              </div>

                              <div className="fee-card-item-actions">
                                <span className={`fee-badge ${item.status === 'PAID' ? 'badge-paid' : item.status === 'PARTIAL' ? 'badge-partial' : 'badge-unpaid'}`}>
                                  {item.status}
                                </span>
                                {item.dueAmount > 0 && (
                                  <button
                                    type="button"
                                    className="fee-btn-collect"
                                    onClick={() => handleOpenPayment(st, item)}
                                  >
                                    Collect
                                  </button>
                                )}
                                {item.paidAmount > item.refundedAmount && (
                                  <button
                                    type="button"
                                    className="fee-btn-refund"
                                    onClick={() => handleProcessRefund(item.id)}
                                  >
                                    Refund
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="fee-table-responsive" ref={tableResponsiveRef}>
            <table className="fee-data-table">
              <thead>
                <tr>
                  <th style={{ width: '44px', textAlign: 'center' }} className="th-center col-sticky-1">
                    <input
                      type="checkbox"
                      checked={students.length > 0 && selectedStudentIds.length === students.length}
                      onChange={() => {
                        if (selectedStudentIds.length === students.length) {
                          setSelectedStudentIds([]);
                        } else {
                          setSelectedStudentIds(students.map((s) => s.student.id));
                        }
                      }}
                      title="Select all students on page"
                      style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                    />
                  </th>
                  <th style={{ width: '38px', textAlign: 'center' }} className="th-center col-sticky-2"></th>
                  <th className="th-student col-sticky-3" style={{ width: '230px' }}>Student</th>
                  <th className="th-center" style={{ width: '110px' }}>Academic Year</th>
                  <th className="th-amount" style={{ width: '105px' }}>Total Fee</th>
                  <th className="th-amount" style={{ width: '95px' }}>Paid</th>
                  <th className="th-amount" style={{ width: '100px' }}>Due</th>
                  <th className="th-amount" style={{ width: '95px' }}>Excess Paid</th>
                  <th className="th-amount" style={{ width: '85px' }}>Refund</th>
                  <th className="th-center" style={{ width: '115px' }}>Paid %</th>
                  <th className="th-center" style={{ width: '105px' }}>Status</th>
                  <th className="th-actions" style={{ width: '205px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={12} style={{ textAlign: 'center', padding: '3.5rem 1rem', color: '#64748b' }}>
                      {isLoading ? (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                          <RefreshCw size={24} className="animate-spin" style={{ color: '#2563eb' }} />
                          <span>Loading authoritative student fees from database...</span>
                        </div>
                      ) : (
                        'No student records found.'
                      )}
                    </td>
                  </tr>
                ) : (
                  students.map((st) => {
                    const isExpanded = !!expandedStudents[st.student.id];
                    const isSelected = selectedStudentIds.includes(st.student.id);

                    return (
                      <React.Fragment key={st.student.id}>
                        <tr className={`${isSelected ? 'row-selected' : ''} ${isExpanded ? 'row-expanded' : ''}`}>
                          <td className="cell-center col-sticky-1">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {
                                setSelectedStudentIds((prev) =>
                                  prev.includes(st.student.id)
                                    ? prev.filter((id) => id !== st.student.id)
                                    : [...prev, st.student.id]
                                );
                              }}
                              style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                            />
                          </td>
                          <td className="cell-center col-sticky-2">
                            <button
                              type="button"
                              className="fee-expand-btn"
                              onClick={() => toggleExpand(st.student.id)}
                              title="Expand fee items"
                            >
                              {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                            </button>
                          </td>
                          <td className="cell-student col-sticky-3">
                            <div className="fee-student-info">
                              <strong className="fee-student-name">{st.student.name}</strong>
                              <div className="fee-student-meta">
                                <span>{st.student.jntuNo}</span>
                                <span className="fee-meta-sep">•</span>
                                <span>{st.student.blockName || 'Main'} / {st.student.roomNumber || '—'}</span>
                              </div>
                              {st.hasActiveDetention && (
                                <span className="fee-detention-badge">
                                  DETENTION: {st.detentionDetails?.detainedYearOfStudy}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="cell-center">
                            <span className="fee-year-badge">{st.academicYear.code}</span>
                          </td>
                          <td className="cell-amount">
                            <strong>₹{st.totalFee.toLocaleString('en-IN')}</strong>
                          </td>
                          <td className="cell-amount text-due-zero" style={{ fontWeight: 600 }}>
                            ₹{st.paidAmount.toLocaleString('en-IN')}
                          </td>
                          <td className="cell-amount">
                            <strong className={st.dueAmount > 0 ? 'text-due-positive' : 'text-due-zero'}>
                              ₹{st.dueAmount.toLocaleString('en-IN')}
                            </strong>
                          </td>
                          <td className="cell-amount">
                            {st.excessPaid > 0 ? `₹${st.excessPaid.toLocaleString('en-IN')}` : '—'}
                          </td>
                          <td className="cell-amount">
                            {st.refundedAmount > 0 ? `₹${st.refundedAmount.toLocaleString('en-IN')}` : '—'}
                          </td>
                          <td className="cell-center">
                            <div className="fee-progress-wrapper">
                              <div className="fee-progress-track">
                                <div
                                  className="fee-progress-fill"
                                  style={{
                                    width: `${Math.min(100, Math.max(0, st.paidPercent))}%`,
                                    backgroundColor: st.paidPercent === 100 ? '#059669' : '#3b82f6',
                                  }}
                                />
                              </div>
                              <span className="fee-progress-text">{st.paidPercent}%</span>
                            </div>
                          </td>
                          <td className="cell-center">
                            <span
                              className={`fee-badge ${
                                st.overallStatus === 'PAID'
                                  ? 'badge-paid'
                                  : st.overallStatus === 'PARTIAL'
                                  ? 'badge-partial'
                                  : st.overallStatus === 'OVERPAID'
                                  ? 'badge-overpaid'
                                  : st.overallStatus === 'NO_FEE'
                                  ? 'badge-neutral'
                                  : 'badge-unpaid'
                              }`}
                            >
                              {st.overallStatus === 'NO_FEE' ? 'No fee applicable' : st.overallStatus}
                            </span>
                          </td>
                          <td className="cell-actions">
                            <div className="fee-actions-group">
                              {st.dueAmount > 0 && (
                                <button
                                  type="button"
                                  className="fee-btn-pay"
                                  onClick={() => handleOpenPayment(st)}
                                >
                                  Pay
                                </button>
                              )}
                              <button
                                type="button"
                                className="fee-btn-action-secondary"
                                onClick={() => handleOpenHistory(st)}
                                title="View Payment Details & History"
                              >
                                <History size={13} />
                                History
                              </button>
                              <button
                                type="button"
                                className="fee-btn-action-outline"
                                onClick={() => handleOpenFine(st)}
                                title="Add Fine to Student"
                              >
                                + Fine
                              </button>
                              <button
                                type="button"
                                className="fee-btn-action-outline"
                                onClick={() => {
                                  setExtraFeeStudent(st);
                                  setExtraFeeForm({
                                    feeType: 'Annual Hostel Mess & Dining Charges',
                                    customFeeType: '',
                                    module: 'HOSTEL',
                                    amount: '',
                                    isBiometricAttendance: false,
                                    startDate: '',
                                    endDate: '',
                                    workingDays: '30',
                                    dailyRate: '150',
                                    markAsPaid: false,
                                    paymentMethod: 'UPI',
                                    bankAccountId: bankAccounts[0]?.id || '',
                                    upiApp: 'PhonePe',
                                    upiReference: '',
                                    chequeNumber: '',
                                    chequeBankName: '',
                                    sbiCollectReference: '',
                                  });
                                  setShowExtraFeeModal(true);
                                }}
                                title="Add Extra Fee"
                              >
                                <Plus size={13} />
                                Extra
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* Expanded Breakdown Rows */}
                        {isExpanded && (
                          <tr>
                            <td colSpan={12} className="cell-breakdown">
                              <div className="fee-breakdown-card">
                                <div className="fee-breakdown-header">
                                  <div className="fee-breakdown-title">
                                    <span className="fee-breakdown-dot"></span>
                                    <strong>Itemized Fee Breakdown for {st.student.name}</strong>
                                    <span className="fee-breakdown-count">({st.items.length} item{st.items.length === 1 ? '' : 's'})</span>
                                  </div>
                                </div>
                                <div className="fee-subtable-responsive">
                                  <table className="fee-subtable">
                                    <thead>
                                      <tr>
                                        <th className="sub-th-type">Fee Type</th>
                                        <th className="sub-th-module">Module</th>
                                        <th className="sub-th-num">Total Fee</th>
                                        <th className="sub-th-num">Paid</th>
                                        <th className="sub-th-num">Concession</th>
                                        <th className="sub-th-num">Due</th>
                                        <th className="sub-th-num">Excess</th>
                                        <th className="sub-th-num">Refund</th>
                                        <th className="sub-th-status">Status</th>
                                        <th className="sub-th-actions">Actions</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {st.items.map((item) => (
                                        <tr key={item.id}>
                                          <td className="sub-td-type">
                                            <strong>{item.feeType}</strong>
                                            {item.isExtraFee && (
                                              <span className="fee-extra-tag">
                                                EXTRA
                                              </span>
                                            )}
                                          </td>
                                          <td className="sub-td-module">
                                            <span className="fee-module-pill">{item.module}</span>
                                          </td>
                                          <td className="sub-td-num">₹{item.totalFee.toLocaleString('en-IN')}</td>
                                          <td className="sub-td-num" style={{ color: '#059669', fontWeight: 600 }}>
                                            ₹{item.paidAmount.toLocaleString('en-IN')}
                                          </td>
                                          <td className="sub-td-num">₹{item.concessionAmount.toLocaleString('en-IN')}</td>
                                          <td className="sub-td-num" style={{ fontWeight: 600, color: item.dueAmount > 0 ? '#e11d48' : '#059669' }}>
                                            ₹{item.dueAmount.toLocaleString('en-IN')}
                                          </td>
                                          <td className="sub-td-num">{item.excessPaid > 0 ? `₹${item.excessPaid.toLocaleString('en-IN')}` : '0'}</td>
                                          <td className="sub-td-num">{item.refundedAmount > 0 ? `₹${item.refundedAmount.toLocaleString('en-IN')}` : '0'}</td>
                                          <td className="sub-td-status">
                                            <span className={`fee-badge ${item.status === 'PAID' ? 'badge-paid' : item.status === 'PARTIAL' ? 'badge-partial' : 'badge-unpaid'}`}>
                                              {item.status}
                                            </span>
                                          </td>
                                          <td className="sub-td-actions">
                                            <div className="sub-actions-group">
                                              {item.dueAmount > 0 && (
                                                <button
                                                  type="button"
                                                  className="fee-btn-collect"
                                                  onClick={() => handleOpenPayment(st, item)}
                                                >
                                                  Collect
                                                </button>
                                              )}
                                              {item.paidAmount > item.refundedAmount && (
                                                <button
                                                  type="button"
                                                  className="fee-btn-refund"
                                                  onClick={() => handleProcessRefund(item.id)}
                                                >
                                                  Refund
                                                </button>
                                              )}
                                            </div>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Table Pagination Footer */}
        {students.length > 0 && (
          <div className="fee-table-footer">
            <div className="fee-pagination-info">
              Showing <strong>{((pagination.page - 1) * pagination.limit) + 1}</strong> to{' '}
              <strong>{Math.min(pagination.page * pagination.limit, pagination.total || students.length)}</strong> of{' '}
              <strong>{pagination.total || students.length}</strong> students
            </div>

            <div className="fee-pagination-controls">
              <button
                type="button"
                className="fee-pagination-btn"
                disabled={pagination.page <= 1}
                onClick={() => setPagination((prev) => ({ ...prev, page: prev.page - 1 }))}
              >
                Previous
              </button>
              <span className="fee-page-indicator">
                Page {pagination.page} of {Math.max(1, pagination.totalPages)}
              </span>
              <button
                type="button"
                className="fee-pagination-btn"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPagination((prev) => ({ ...prev, page: prev.page + 1 }))}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* MODAL: PAYMENT COLLECTION (UPI, CHEQUE, SBI COLLECT)                */}
      {/* =================================================================== */}
      {showPaymentModal && paymentTargetStudent && (
        <div className="fee-modal-backdrop" onClick={() => setShowPaymentModal(false)}>
          <div className="fee-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="fee-modal-header">
              <h3>
                Record Fee Payment • {paymentTargetStudent.student.name} ({paymentTargetStudent.student.jntuNo})
              </h3>
              <button
                type="button"
                className="fee-modal-close-btn"
                onClick={() => setShowPaymentModal(false)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRecordPayment}>
              <div className="fee-modal-body">
                {paymentTargetItem && (
                  <div style={{ padding: '0.75rem', backgroundColor: '#eff6ff', borderRadius: '6px', marginBottom: '1rem', fontSize: '0.875rem' }}>
                    <strong>Allocating To:</strong> {paymentTargetItem.feeType} ({paymentTargetItem.module}) — Due: ₹{paymentTargetItem.dueAmount.toLocaleString('en-IN')}
                  </div>
                )}

                {/* Full vs Partial Toggle */}
                {(() => {
                  const maxDue = paymentTargetItem ? paymentTargetItem.dueAmount : (paymentTargetStudent?.dueAmount ?? 0);
                  return (
                    <>
                      <div className="fee-form-group">
                        <label>Payment Mode</label>
                        <div style={{ display: 'flex', gap: '1rem' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                            <input
                              type="radio"
                              name="payType"
                              checked={paymentType === 'FULL'}
                              onChange={() => {
                                setPaymentType('FULL');
                                setPaymentAmount(maxDue.toString());
                              }}
                            />
                            <span>Pay Full Due (₹{maxDue.toLocaleString('en-IN')})</span>
                          </label>

                          <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                            <input
                              type="radio"
                              name="payType"
                              checked={paymentType === 'PARTIAL'}
                              onChange={() => setPaymentType('PARTIAL')}
                            />
                            <span>Pay Partial Amount</span>
                          </label>
                        </div>
                      </div>

                      {/* Amount Input */}
                      <div className="fee-form-group">
                        <label>Amount to Collect (INR)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="1"
                          max={maxDue}
                          className="fee-form-input"
                          value={paymentAmount}
                          onChange={(e) => setPaymentAmount(e.target.value)}
                          disabled={paymentType === 'FULL'}
                          required
                        />
                      </div>
                    </>
                  );
                })()}

                {/* Payment Method Selector: CASH first */}
                <div className="fee-form-group">
                  <label>Payment Method</label>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`fee-tab-button ${paymentMethod === 'CASH' ? 'active' : ''}`}
                      style={{ flex: 1, minWidth: '80px', justifyContent: 'center', border: '1px solid #cbd5e1', borderRadius: '6px' }}
                      onClick={() => setPaymentMethod('CASH')}
                    >
                      💵 1. CASH
                    </button>
                    <button
                      type="button"
                      className={`fee-tab-button ${paymentMethod === 'UPI' ? 'active' : ''}`}
                      style={{ flex: 1, minWidth: '80px', justifyContent: 'center', border: '1px solid #cbd5e1', borderRadius: '6px' }}
                      onClick={() => setPaymentMethod('UPI')}
                    >
                      2. UPI
                    </button>
                    <button
                      type="button"
                      className={`fee-tab-button ${paymentMethod === 'CHEQUE' ? 'active' : ''}`}
                      style={{ flex: 1, minWidth: '80px', justifyContent: 'center', border: '1px solid #cbd5e1', borderRadius: '6px' }}
                      onClick={() => setPaymentMethod('CHEQUE')}
                    >
                      3. Cheque
                    </button>
                    <button
                      type="button"
                      className={`fee-tab-button ${paymentMethod === 'SBI_COLLECT' ? 'active' : ''}`}
                      style={{ flex: 1, minWidth: '80px', justifyContent: 'center', border: '1px solid #cbd5e1', borderRadius: '6px' }}
                      onClick={() => setPaymentMethod('SBI_COLLECT')}
                    >
                      4. SBI Collect
                    </button>
                  </div>
                </div>

                {/* Dynamic Fields: CASH (Simple flow: Balance, Cash Received, Live Remaining, Staff name) */}
                {paymentMethod === 'CASH' && (() => {
                  const maxDue = paymentTargetItem ? paymentTargetItem.dueAmount : (paymentTargetStudent?.dueAmount ?? 0);
                  const rem = Math.max(0, maxDue - (parseFloat(paymentAmount) || 0));
                  return (
                    <div style={{ backgroundColor: '#f0fdf4', padding: '1rem', borderRadius: '8px', border: '1px solid #86efac', marginBottom: '1rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem', fontSize: '0.875rem' }}>
                        <span style={{ color: '#166534', fontWeight: 600 }}>Total Fee Balance:</span>
                        <span style={{ fontWeight: 700, color: '#1e293b' }}>₹{maxDue.toLocaleString('en-IN')}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem', fontSize: '0.875rem' }}>
                        <span style={{ color: '#166534', fontWeight: 600 }}>Cash Amount Entering:</span>
                        <span style={{ fontWeight: 700, color: '#15803d' }}>₹{(parseFloat(paymentAmount) || 0).toLocaleString('en-IN')}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '0.5rem', borderTop: '1px dashed #86efac', fontSize: '0.95rem' }}>
                        <span style={{ color: '#166534', fontWeight: 700 }}>Remaining Balance:</span>
                        <span style={{ fontWeight: 800, color: rem === 0 ? '#15803d' : '#b45309' }}>
                          ₹{rem.toLocaleString('en-IN')}
                        </span>
                      </div>

                      <div className="fee-form-group" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
                        <label style={{ fontSize: '0.8125rem', color: '#166534', fontWeight: 600 }}>Cash Received By (Administrator / Officer)</label>
                        <input
                          type="text"
                          className="fee-form-input"
                          value={cashReceivedBy}
                          onChange={(e) => setCashReceivedBy(e.target.value)}
                          placeholder="Administrator Name"
                          required
                        />
                      </div>
                    </div>
                  );
                })()}

                {/* Bank Account Selection (Hidden for CASH to keep cash collection simple) */}
                {paymentMethod !== 'CASH' && (
                  <div className="fee-form-group">
                    <label>Deposit To Bank Account</label>
                    <select
                      className="fee-form-select"
                      value={selectedBankAccountId}
                      onChange={(e) => setSelectedBankAccountId(e.target.value)}
                      required
                    >
                      {bankAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.displayLabel} [{acc.accountIdentifier}]
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Dynamic Fields: UPI */}
                {paymentMethod === 'UPI' && (
                  <div style={{ backgroundColor: '#f8fafc', padding: '1rem', borderRadius: '6px', border: '1px solid #e2e8f0', marginBottom: '1rem' }}>
                    <div className="fee-form-group">
                      <label>UPI Application</label>
                      <select
                        className="fee-form-select"
                        value={upiApp}
                        onChange={(e) => setUpiApp(e.target.value)}
                      >
                        <option value="PhonePe">PhonePe</option>
                        <option value="Google Pay">Google Pay</option>
                        <option value="Paytm">Paytm</option>
                        <option value="Other UPI">Other UPI</option>
                      </select>
                    </div>

                    <div className="fee-form-group">
                      <label>UPI Reference / Transaction ID</label>
                      <input
                        type="text"
                        className="fee-form-input"
                        placeholder="e.g. 482910482910 or UPI-29482"
                        value={upiReference}
                        onChange={(e) => setUpiReference(e.target.value.toUpperCase())}
                        required
                      />
                    </div>
                  </div>
                )}

                {/* Dynamic Fields: CHEQUE */}
                {paymentMethod === 'CHEQUE' && (
                  <div style={{ backgroundColor: '#f8fafc', padding: '1rem', borderRadius: '6px', border: '1px solid #e2e8f0', marginBottom: '1rem' }}>
                    <div className="fee-form-row">
                      <div className="fee-form-group" style={{ flex: 1 }}>
                        <label>Cheque Number</label>
                        <input
                          type="text"
                          className="fee-form-input"
                          placeholder="e.g. 004821"
                          value={chequeNumber}
                          onChange={(e) => setChequeNumber(e.target.value)}
                          required
                        />
                      </div>
                      <div className="fee-form-group" style={{ flex: 1 }}>
                        <label>Issuing Bank Name</label>
                        <input
                          type="text"
                          className="fee-form-input"
                          placeholder="e.g. State Bank of India"
                          value={chequeBankName}
                          onChange={(e) => setChequeBankName(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="fee-form-group">
                      <label>Received By Staff (Name / ID)</label>
                      <input
                        type="text"
                        className="fee-form-input"
                        value={chequeReceivedBy}
                        onChange={(e) => setChequeReceivedBy(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                )}

                {/* Dynamic Fields: SBI COLLECT */}
                {paymentMethod === 'SBI_COLLECT' && (
                  <div style={{ backgroundColor: '#f8fafc', padding: '1rem', borderRadius: '6px', border: '1px solid #e2e8f0', marginBottom: '1rem' }}>
                    <div className="fee-form-group">
                      <label>SBI Collect Reference / Transaction ID</label>
                      <input
                        type="text"
                        className="fee-form-input"
                        placeholder="e.g. DU12345678"
                        value={sbiCollectReference}
                        onChange={(e) => setSbiCollectReference(e.target.value.toUpperCase())}
                        required
                      />
                    </div>

                    <div className="fee-form-group">
                      <label>Verified By Staff (Name / ID)</label>
                      <input
                        type="text"
                        className="fee-form-input"
                        value={sbiVerifiedBy}
                        onChange={(e) => setSbiVerifiedBy(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="fee-modal-footer">
                <button
                  type="button"
                  className="fee-btn-secondary"
                  onClick={() => setShowPaymentModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="fee-btn-primary">
                  {paymentMethod === 'CASH'
                    ? `Save Cash Payment (₹${parseFloat(paymentAmount || '0').toLocaleString('en-IN')})`
                    : `Confirm Payment (₹${parseFloat(paymentAmount || '0').toLocaleString('en-IN')})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: ADD FINE                                                     */}
      {/* =================================================================== */}
      {showFineModal && fineStudent && (
        <div className="fee-modal-backdrop" onClick={() => setShowFineModal(false)}>
          <div className="fee-modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px' }}>
            <div className="fee-modal-header">
              <h3>
                Add Fine • {fineStudent.student.name} ({fineStudent.student.jntuNo})
              </h3>
              <button
                type="button"
                className="fee-modal-close-btn"
                onClick={() => setShowFineModal(false)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitFine}>
              <div className="fee-modal-body">
                <div style={{ backgroundColor: '#fef2f2', padding: '0.75rem', borderRadius: '6px', border: '1px solid #fecaca', marginBottom: '1rem', fontSize: '0.875rem', color: '#991b1b' }}>
                  <strong>Student:</strong> {fineStudent.student.name} ({fineStudent.student.jntuNo}) • Current Due: ₹{fineStudent.dueAmount.toLocaleString('en-IN')}
                </div>

                <div className="fee-form-group">
                  <label>Fine Amount (INR)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    className="fee-form-input"
                    placeholder="Enter fine amount (e.g. 500)"
                    value={fineAmount}
                    onChange={(e) => setFineAmount(e.target.value)}
                    required
                    autoFocus
                  />
                </div>

                <div className="fee-form-group">
                  <label>Reason for Fine</label>
                  <input
                    type="text"
                    className="fee-form-input"
                    placeholder="e.g. Late fee, Property damage, Disciplinary fine"
                    value={fineReason}
                    onChange={(e) => setFineReason(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="fee-modal-footer">
                <button
                  type="button"
                  className="fee-btn-secondary"
                  onClick={() => setShowFineModal(false)}
                  disabled={isSubmittingFine}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="fee-btn-primary"
                  disabled={isSubmittingFine}
                  style={{ backgroundColor: '#dc2626', borderColor: '#b91c1c' }}
                >
                  {isSubmittingFine ? 'Adding Fine...' : 'Add Fine'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: PRINTABLE RECEIPT                                            */}
      {/* =================================================================== */}
      {showReceiptModal && currentReceiptData && (
        <div className="fee-modal-backdrop" onClick={() => setShowReceiptModal(false)}>
          <div className="fee-modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '540px' }}>
            <div className="fee-modal-header">
              <h3>Official Fee Receipt</h3>
              <button
                type="button"
                className="fee-modal-close-btn"
                onClick={() => setShowReceiptModal(false)}
              >
                ✕
              </button>
            </div>

            <div className="fee-modal-body">
              <div className="fee-receipt-paper">
                <div className="fee-receipt-header">
                  <h2 className="fee-receipt-logo-title">HARSHA INSTITUTION OF TECHNOLOGY</h2>
                  <p className="fee-receipt-sub">Student Hostel & College Fee Administration</p>
                  <div className="fee-receipt-number-badge">
                    RECEIPT: {currentReceiptData.receiptNumber}
                  </div>
                </div>

                <div className="fee-receipt-row">
                  <span>Student Name:</span>
                  <strong>{currentReceiptData.student?.name}</strong>
                </div>

                <div className="fee-receipt-row">
                  <span>JNTU / Roll No:</span>
                  <strong>{currentReceiptData.student?.jntuNo}</strong>
                </div>

                <div className="fee-receipt-row">
                  <span>Academic Year:</span>
                  <span>{currentReceiptData.academicYear?.code}</span>
                </div>

                <div className="fee-receipt-row">
                  <span>Payment Method:</span>
                  <strong>{currentReceiptData.paymentMethod}</strong>
                </div>

                <div className="fee-receipt-row">
                  <span>Transaction Ref:</span>
                  <span>{currentReceiptData.transactionReference}</span>
                </div>

                <div className="fee-receipt-row">
                  <span>Bank Account:</span>
                  <span>{currentReceiptData.bankAccount?.name}</span>
                </div>

                <div className="fee-receipt-row">
                  <span>Date & Time:</span>
                  <span>{new Date(currentReceiptData.timestamp).toLocaleString('en-IN')}</span>
                </div>

                <div className="fee-receipt-row bold">
                  <span>Total Amount Paid:</span>
                  <span>₹{Number(currentReceiptData.totalAmount).toLocaleString('en-IN')}</span>
                </div>

                {currentReceiptData.allocations && currentReceiptData.allocations.length > 0 && (
                  <div style={{ marginTop: '0.75rem', fontSize: '0.8125rem' }}>
                    <div style={{ fontWeight: 700, marginBottom: '0.25rem' }}>Allocated Towards:</div>
                    {currentReceiptData.allocations.map((a: any, idx: number) => (
                      <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', color: '#475569' }}>
                        <span>• {a.feeType}</span>
                        <span>₹{Number(a.amount).toLocaleString('en-IN')}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ marginTop: '1.5rem', textAlign: 'center', fontSize: '0.75rem', color: '#64748b' }}>
                  Recorded by: {currentReceiptData.recordedBy} • Authoritative PostgreSQL Record
                </div>
              </div>
            </div>

            <div className="fee-modal-footer">
              <button
                type="button"
                className="fee-btn-secondary"
                onClick={() => setShowReceiptModal(false)}
              >
                Close
              </button>
              <button
                type="button"
                className="fee-btn-primary"
                onClick={() => window.print()}
              >
                <Printer size={16} />
                Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: PAYMENT HISTORY & REFUND WORKFLOW                             */}
      {/* =================================================================== */}
      {showHistoryModal && historyStudent && (
        <div className="fee-modal-backdrop" onClick={() => setShowHistoryModal(false)}>
          <div className="fee-modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '750px' }}>
            <div className="fee-modal-header">
              <h3>
                Payment History • {historyStudent.student.name} ({historyStudent.student.jntuNo})
              </h3>
              <button
                type="button"
                className="fee-modal-close-btn"
                onClick={() => setShowHistoryModal(false)}
              >
                ✕
              </button>
            </div>

            <div className="fee-modal-body">
              {historyPayments.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                  No payment transactions recorded yet for this student in current academic year.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {historyPayments.map((p) => (
                    <div
                      key={p.id}
                      style={{
                        backgroundColor: '#f8fafc',
                        padding: '1rem',
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                        <div>
                          <strong style={{ fontSize: '1rem' }}>{p.receiptNumber}</strong>
                          <span
                            style={{
                              marginLeft: '0.5rem',
                              fontSize: '0.75rem',
                              padding: '0.15rem 0.4rem',
                              backgroundColor: '#ecfdf5',
                              color: '#059669',
                              borderRadius: '4px',
                              fontWeight: 700,
                            }}
                          >
                            {p.paymentMethod}
                          </span>
                        </div>
                        <strong style={{ fontSize: '1.125rem', color: '#059669' }}>
                          ₹{Number(p.amount).toLocaleString('en-IN')}
                        </strong>
                      </div>

                      <div style={{ fontSize: '0.8125rem', color: '#475569', lineHeight: 1.5 }}>
                        <div>
                          <strong>Reference:</strong> {p.transactionReference}
                        </div>
                        <div>
                          <strong>Deposited To:</strong> {p.bankAccount?.name} ({p.bankAccount?.accountIdentifier})
                        </div>
                        <div>
                          <strong>Date:</strong> {new Date(p.createdAt).toLocaleString('en-IN')} • Recorded by: {p.recordedBy}
                        </div>
                      </div>

                      {p.refunds && p.refunds.length > 0 && (
                        <div style={{ marginTop: '0.5rem', backgroundColor: '#fff1f2', padding: '0.5rem', borderRadius: '4px', fontSize: '0.75rem', color: '#be123c' }}>
                          <strong>Refunds Recorded:</strong>
                          {p.refunds.map((rf: any, i: number) => (
                            <div key={i}>
                              ₹{Number(rf.amount).toLocaleString('en-IN')} — Reason: {rf.reason}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="fee-modal-footer">
              <button
                type="button"
                className="fee-btn-secondary"
                onClick={() => setShowHistoryModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: ADD / PAY EXTRA FEE (SINGLE OR MULTIPLE STUDENTS)            */}
      {/* =================================================================== */}
      {showExtraFeeModal && (extraFeeStudent || selectedStudentIds.length > 0 || students.length > 0) && (() => {
        const targetStudents = extraFeeStudent
          ? [extraFeeStudent]
          : selectedStudentIds.length > 0
          ? students.filter((s) => selectedStudentIds.includes(s.student.id))
          : students;

        return (
          <div className="fee-modal-backdrop" onClick={() => setShowExtraFeeModal(false)}>
            <div className="fee-modal-dialog" style={{ maxWidth: '580px', width: '100%' }} onClick={(e) => e.stopPropagation()}>
              <div className="fee-modal-header" style={{ backgroundColor: '#151B54', color: '#ffffff' }}>
                <h3 style={{ color: '#ffffff', margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>
                  {extraFeeStudent
                    ? `Add Extra Fee • ${extraFeeStudent.student.name} (${extraFeeStudent.student.jntuNo})`
                    : `Add Extra Fee • ${targetStudents.length} Students Selected`}
                </h3>
                <button
                  type="button"
                  className="fee-modal-close-btn"
                  style={{ color: '#94A3B8' }}
                  onClick={() => setShowExtraFeeModal(false)}
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleAddExtraFee}>
                <div className="fee-modal-body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
                  {/* Selected Students Preview */}
                  {!extraFeeStudent && (
                    <div style={{ backgroundColor: '#F8FAFC', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid #E2E8F0', marginBottom: '1rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          Target Recipients ({targetStudents.length} Students)
                        </span>
                        <div style={{ display: 'flex', gap: '0.35rem' }}>
                          <button
                            type="button"
                            style={{ border: 'none', background: 'transparent', color: '#2563EB', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}
                            onClick={() => setSelectedStudentIds(students.map((s) => s.student.id))}
                          >
                            Select All ({students.length})
                          </button>
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', maxHeight: '110px', overflowY: 'auto' }}>
                        {targetStudents.map((st) => (
                          <span
                            key={st.student.id}
                            style={{
                              backgroundColor: '#EEF2FF',
                              color: '#151B54',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              padding: '0.2rem 0.5rem',
                              borderRadius: '6px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                            }}
                          >
                            {st.student.name} ({st.student.jntuNo})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Fee Type Selection */}
                  <div className="fee-form-group">
                    <label>Fee Type Category</label>
                    <select
                      className="fee-form-select"
                      value={extraFeeForm.feeType}
                      onChange={(e) => setExtraFeeForm({ ...extraFeeForm, feeType: e.target.value })}
                    >
                      <option value="Hostel Maintenance & Amenity Fee">Hostel Maintenance & Amenity Fee</option>
                      <option value="Annual Hostel Mess & Dining Charges">Annual Hostel Mess & Dining Charges</option>
                      <option value="Disciplinary Fine / Late Fee">Disciplinary Fine / Late Fee</option>
                      <option value="Room Damage Penalty">Room Damage Penalty</option>
                      <option value="Electricity & AC Surcharge">Electricity & AC Surcharge</option>
                      <option value="Laundry & Linen Services">Laundry & Linen Services</option>
                      <option value="Gym & Recreation Membership">Gym & Recreation Membership</option>
                      <option value="Special Fest / Event Contribution">Special Fest / Event Contribution</option>
                      <option value="CUSTOM">Custom / Other Fee Name...</option>
                    </select>
                  </div>

                  {extraFeeForm.feeType === 'CUSTOM' && (
                    <div className="fee-form-group">
                      <label>Enter Custom Fee Name</label>
                      <input
                        type="text"
                        className="fee-form-input"
                        placeholder="e.g. Study Tour Transportation Fee"
                        value={extraFeeForm.customFeeType}
                        onChange={(e) => setExtraFeeForm({ ...extraFeeForm, customFeeType: e.target.value })}
                        required
                      />
                    </div>
                  )}

                  <div className="fee-form-group">
                    <label>Module Scope</label>
                    <select
                      className="fee-form-select"
                      value={extraFeeForm.module}
                      onChange={(e) => setExtraFeeForm({ ...extraFeeForm, module: e.target.value })}
                    >
                      <option value="HOSTEL">Hostel</option>
                      <option value="COLLEGE">College</option>
                    </select>
                  </div>



                  {extraFeeForm.isBiometricAttendance ? (
                    <div style={{ backgroundColor: '#eff6ff', padding: '1rem', borderRadius: '8px', border: '1px solid #bfdbfe', marginBottom: '1rem' }}>
                      <div className="fee-form-row">
                        <div className="fee-form-group" style={{ flex: 1 }}>
                          <label>Start Date</label>
                          <input
                            type="date"
                            className="fee-form-input"
                            value={extraFeeForm.startDate}
                            onChange={(e) => setExtraFeeForm({ ...extraFeeForm, startDate: e.target.value })}
                            required
                          />
                        </div>
                        <div className="fee-form-group" style={{ flex: 1 }}>
                          <label>End Date</label>
                          <input
                            type="date"
                            className="fee-form-input"
                            value={extraFeeForm.endDate}
                            onChange={(e) => setExtraFeeForm({ ...extraFeeForm, endDate: e.target.value })}
                            required
                          />
                        </div>
                      </div>

                      <div className="fee-form-row">
                        <div className="fee-form-group" style={{ flex: 1 }}>
                          <label>Working Days in Month</label>
                          <input
                            type="number"
                            className="fee-form-input"
                            value={extraFeeForm.workingDays}
                            onChange={(e) => setExtraFeeForm({ ...extraFeeForm, workingDays: e.target.value })}
                            required
                          />
                        </div>
                        <div className="fee-form-group" style={{ flex: 1 }}>
                          <label>Daily Mess Rate (INR)</label>
                          <input
                            type="number"
                            className="fee-form-input"
                            value={extraFeeForm.dailyRate}
                            onChange={(e) => setExtraFeeForm({ ...extraFeeForm, dailyRate: e.target.value })}
                            required
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="fee-form-group">
                      <label>Amount per Student (INR)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        className="fee-form-input"
                        placeholder="e.g. 1500"
                        value={extraFeeForm.amount}
                        onChange={(e) => setExtraFeeForm({ ...extraFeeForm, amount: e.target.value })}
                        required
                      />
                    </div>
                  )}

                  {/* Immediate Payment Option (Pay Extra Fee) */}
                  <div style={{ backgroundColor: '#F0FDF4', border: '1px solid #BBF7D0', padding: '0.85rem 1rem', borderRadius: '8px', marginTop: '0.75rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={extraFeeForm.markAsPaid}
                        onChange={(e) => setExtraFeeForm({ ...extraFeeForm, markAsPaid: e.target.checked })}
                      />
                      <strong style={{ color: '#065F46', fontSize: '0.875rem' }}>
                        Mark as Paid Immediately (Collect Payment Now)
                      </strong>
                    </label>

                    {extraFeeForm.markAsPaid && (
                      <div style={{ marginTop: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        <div className="fee-form-row">
                          <div className="fee-form-group" style={{ flex: 1 }}>
                            <label>Payment Method</label>
                            <select
                              className="fee-form-select"
                              value={extraFeeForm.paymentMethod}
                              onChange={(e) => setExtraFeeForm({ ...extraFeeForm, paymentMethod: e.target.value as any })}
                            >
                              <option value="UPI">UPI Payment</option>
                              <option value="SBI_COLLECT">SBI Collect</option>
                              <option value="CHEQUE">Cheque / DD</option>
                            </select>
                          </div>

                          <div className="fee-form-group" style={{ flex: 1 }}>
                            <label>Receiving Bank Account</label>
                            <select
                              className="fee-form-select"
                              value={extraFeeForm.bankAccountId}
                              onChange={(e) => setExtraFeeForm({ ...extraFeeForm, bankAccountId: e.target.value })}
                              required={extraFeeForm.markAsPaid}
                            >
                              {bankAccounts.map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.bankName} - {acc.accountNumber.slice(-4)} ({acc.accountIdentifier || acc.kind})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {extraFeeForm.paymentMethod === 'UPI' && (
                          <div className="fee-form-row">
                            <div className="fee-form-group" style={{ flex: 1 }}>
                              <label>UPI App</label>
                              <select
                                className="fee-form-select"
                                value={extraFeeForm.upiApp}
                                onChange={(e) => setExtraFeeForm({ ...extraFeeForm, upiApp: e.target.value })}
                              >
                                <option value="PhonePe">PhonePe</option>
                                <option value="GooglePay">Google Pay</option>
                                <option value="Paytm">Paytm</option>
                                <option value="BHIM">BHIM UPI</option>
                                <option value="Other">Other UPI</option>
                              </select>
                            </div>
                            <div className="fee-form-group" style={{ flex: 1 }}>
                              <label>UPI Transaction Ref (Optional)</label>
                              <input
                                type="text"
                                className="fee-form-input"
                                placeholder="e.g. UPI39482938"
                                value={extraFeeForm.upiReference}
                                onChange={(e) => setExtraFeeForm({ ...extraFeeForm, upiReference: e.target.value })}
                              />
                            </div>
                          </div>
                        )}

                        {extraFeeForm.paymentMethod === 'SBI_COLLECT' && (
                          <div className="fee-form-group">
                            <label>SBI Collect Reference (DU Number)</label>
                            <input
                              type="text"
                              className="fee-form-input"
                              placeholder="e.g. DUG1234567"
                              value={extraFeeForm.sbiCollectReference}
                              onChange={(e) => setExtraFeeForm({ ...extraFeeForm, sbiCollectReference: e.target.value })}
                            />
                          </div>
                        )}

                        {extraFeeForm.paymentMethod === 'CHEQUE' && (
                          <div className="fee-form-row">
                            <div className="fee-form-group" style={{ flex: 1 }}>
                              <label>Cheque Number</label>
                              <input
                                type="text"
                                className="fee-form-input"
                                placeholder="e.g. 104928"
                                value={extraFeeForm.chequeNumber}
                                onChange={(e) => setExtraFeeForm({ ...extraFeeForm, chequeNumber: e.target.value })}
                              />
                            </div>
                            <div className="fee-form-group" style={{ flex: 1 }}>
                              <label>Drawee Bank Name</label>
                              <input
                                type="text"
                                className="fee-form-input"
                                placeholder="e.g. State Bank of India"
                                value={extraFeeForm.chequeBankName}
                                onChange={(e) => setExtraFeeForm({ ...extraFeeForm, chequeBankName: e.target.value })}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="fee-modal-footer">
                  <button
                    type="button"
                    className="fee-btn-secondary"
                    onClick={() => setShowExtraFeeModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="fee-btn-primary"
                    style={{ backgroundColor: '#10B981', borderColor: '#10B981' }}
                  >
                    {extraFeeForm.markAsPaid
                      ? `Charge & Collect for ${targetStudents.length} Student(s)`
                      : `Apply Extra Fee to ${targetStudents.length} Student(s)`}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* =================================================================== */}
      {/* MODAL: PROMOTE STUDENTS                                             */}
      {/* =================================================================== */}
      {showPromoteModal && (
        <div className="fee-modal-backdrop" onClick={() => setShowPromoteModal(false)}>
          <div className="fee-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="fee-modal-header">
              <h3>Promote Students</h3>
              <button
                type="button"
                className="fee-modal-close-btn"
                onClick={() => setShowPromoteModal(false)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handlePromoteStudents}>
              <div className="fee-modal-body">
                <p style={{ fontSize: '0.875rem', color: '#475569', marginBottom: '1rem' }}>
                  Promote students from the currently selected academic year to the target academic year.
                  <strong> Students with active academic detentions will be automatically held back.</strong>
                </p>

                <div className="fee-form-group">
                  <label>Promotion Type</label>
                  <select
                    className="fee-form-select"
                    value={promotionType}
                    onChange={(e) => setPromotionType(e.target.value as any)}
                  >
                    <option value="ACADEMIC_YEAR">Promote Academic Year</option>
                    <option value="SEMESTER">Promote Semester</option>
                  </select>
                </div>

                <div className="fee-form-group">
                  <label>Target Academic Year</label>
                  <select
                    className="fee-form-select"
                    value={targetAcademicYearId}
                    onChange={(e) => setTargetAcademicYearId(e.target.value)}
                    required
                  >
                    <option value="">Select Target Year</option>
                    {academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.code} ({y.name})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="fee-modal-footer">
                <button
                  type="button"
                  className="fee-btn-secondary"
                  onClick={() => setShowPromoteModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="fee-btn-primary">
                  Execute Promotion
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: SEND DUE NOTIFICATIONS                                       */}
      {/* =================================================================== */}
      {showNotificationModal && (
        <div className="fee-modal-backdrop" onClick={() => setShowNotificationModal(false)}>
          <div className="fee-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="fee-modal-header">
              <h3>Send Fee Due Notifications</h3>
              <button
                type="button"
                className="fee-modal-close-btn"
                onClick={() => setShowNotificationModal(false)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSendNotifications}>
              <div className="fee-modal-body">
                <p style={{ fontSize: '0.875rem', color: '#475569', marginBottom: '1rem' }}>
                  Broadcast formal fee due reminders into the Student Portal notifications feed for all residents with outstanding balances in the active academic year.
                </p>

                <div className="fee-form-group">
                  <label>Custom Message (Optional)</label>
                  <textarea
                    className="fee-form-textarea"
                    rows={3}
                    placeholder="Leave empty to use institutional default fee due notification template..."
                    value={notificationMessage}
                    onChange={(e) => setNotificationMessage(e.target.value)}
                  />
                </div>
              </div>

              <div className="fee-modal-footer">
                <button
                  type="button"
                  className="fee-btn-secondary"
                  onClick={() => setShowNotificationModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="fee-btn-primary">
                  <Bell size={16} />
                  Send to All Students with Dues
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: BULK FEE ADJUSTMENT (FINE / DISCOUNT)                        */}
      {/* =================================================================== */}
      {showBulkAdjustModal && (
        <div className="fee-modal-backdrop" onClick={() => setShowBulkAdjustModal(false)}>
          <div className="fee-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="fee-modal-header">
              <h3>Bulk Fee Adjustment</h3>
              <button
                type="button"
                className="fee-modal-close-btn"
                onClick={() => setShowBulkAdjustModal(false)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleBulkAdjustment}>
              <div className="fee-modal-body">
                <div className="fee-form-group">
                  <label>Adjustment Type</label>
                  <select
                    className="fee-form-select"
                    value={bulkAdjustForm.adjustmentType}
                    onChange={(e) => setBulkAdjustForm({ ...bulkAdjustForm, adjustmentType: e.target.value })}
                  >
                    <option value="DISCOUNT">Concession / Discount (Reduces Dues)</option>
                    <option value="FINE">Administrative Fine / Penalty (Increases Dues)</option>
                  </select>
                </div>

                <div className="fee-form-group">
                  <label>Adjustment Amount per Fee Item (INR)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    className="fee-form-input"
                    placeholder="e.g. 500"
                    value={bulkAdjustForm.amount}
                    onChange={(e) => setBulkAdjustForm({ ...bulkAdjustForm, amount: e.target.value })}
                    required
                  />
                </div>

                <div className="fee-form-group">
                  <label>Audit Reason</label>
                  <textarea
                    className="fee-form-textarea"
                    rows={2}
                    placeholder="e.g. Late fee waiver approved by warden"
                    value={bulkAdjustForm.reason}
                    onChange={(e) => setBulkAdjustForm({ ...bulkAdjustForm, reason: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="fee-modal-footer">
                <button
                  type="button"
                  className="fee-btn-secondary"
                  onClick={() => setShowBulkAdjustModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="fee-btn-primary">
                  Apply Bulk Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: BULK EXCEL IMPORT                                            */}
      {/* =================================================================== */}
      {showBulkImportModal && (
        <div className="fee-modal-backdrop" onClick={() => setShowBulkImportModal(false)}>
          <div className="fee-modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '650px' }}>
            <div className="fee-modal-header">
              <h3>Bulk Import Fees (Excel)</h3>
              <button
                type="button"
                className="fee-modal-close-btn"
                onClick={() => setShowBulkImportModal(false)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleImportExcel}>
              <div className="fee-modal-body">
                <p style={{ fontSize: '0.875rem', color: '#475569', marginBottom: '1rem' }}>
                  Upload a spreadsheet (.xlsx or .xls) with columns: <code>JNTU / Roll No</code>, <code>Fee Type</code>, <code>Amount</code>, <code>Module</code>.
                </p>

                <div className="fee-form-group">
                  <label>Select Spreadsheet File</label>
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    className="fee-form-input"
                    onChange={(e) => setExcelFile(e.target.files?.[0] || null)}
                    required
                  />
                </div>

                {importSummary && (
                  <div style={{ backgroundColor: '#ecfdf5', padding: '1rem', borderRadius: '6px', marginTop: '1rem' }}>
                    <strong>Processed {importSummary.totalRows} rows:</strong> {importSummary.successRows} successfully imported, {importSummary.failedRows} failed.
                  </div>
                )}

                {importErrors.length > 0 && (
                  <div style={{ backgroundColor: '#fff1f2', padding: '1rem', borderRadius: '6px', marginTop: '1rem', maxHeight: '150px', overflowY: 'auto' }}>
                    <strong style={{ color: '#be123c' }}>Validation Errors:</strong>
                    <ul style={{ margin: '0.5rem 0 0 1rem', padding: 0, fontSize: '0.75rem', color: '#be123c' }}>
                      {importErrors.map((err, i) => (
                        <li key={i}>
                          Row {err.row}: {err.error}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="fee-modal-footer">
                <button
                  type="button"
                  className="fee-btn-secondary"
                  onClick={() => setShowBulkImportModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="fee-btn-primary">
                  <Upload size={16} />
                  Validate & Import
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

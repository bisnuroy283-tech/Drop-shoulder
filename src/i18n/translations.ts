import type { Language } from '../types/ledger';

export interface TranslationStrings {
  brandTitle: string;
  print: string;
  navDailyChart: string;
  navSheets: string;
  navProfiles: string;
  navAdmin: string;
  navSettings: string;
  signInTitle: string;
  signInSubtitle: string;
  signInButton: string;
  signingIn: string;
  signOut: string;
  authErrorPrefix: string;
  savedSheetsTitle: string;
  newSheetButton: string;
  downloadAllCsv: string;
  noSheetsYet: string;
  sheetTitleLabel: string;
  sheetTitlePlaceholder: string;
  sheetDateLabel: string;
  prevDay: string;
  nextDay: string;
  todayLabel: string;
  quickPickNamesLabel: string;
  yearLabel: string;
  monthLabel: string;
  dayLabel: string;
  weekdayLabel: string;
  deleteSheetAction: string;
  confirmDeleteSheet: string;
  importLocalBanner: (count: number) => string;
  importLocalButton: string;
  dismissImport: string;
  rateSettingLabel: string;
  ratePerThousandUnit: string;
  rateHint: string;
  currencyUnit: string;
  currencyShort: string;
  bricksUnit: string;
  formHeading: string;
  nameLabel: string;
  namePlaceholder: string;
  qty1Label: string;
  qty1Placeholder: string;
  qty2Label: string;
  qty2Placeholder: string;
  addButton: string;
  previewLabel: string;
  sheetTitle: string;
  dailyPlateChartTitle: string;
  saveChartButton: string;
  savingChartButton: string;
  chartSavedNotice: string;
  entriesCount: (n: number) => string;
  sheetsCount: (n: number) => string;
  workersCount: (n: number) => string;
  daysCount: (n: number) => string;
  rateMeta: (rate: number) => string;
  searchPlaceholder: string;
  searchWorkerPlaceholder: string;
  clearFilter: string;
  copyText: string;
  copied: string;
  exportCsv: string;
  clearAll: string;
  confirmClear: string;
  cancel: string;
  colDate: string;
  colName: string;
  colCalc: string;
  colBricks: string;
  colAmount: string;
  colCount: string;
  grandTotal: string;
  filteredTotal: string;
  allEntriesTotal: string;
  totalBricksLabel: string;
  totalAmountLabel: string;
  editAction: string;
  deleteAction: string;
  saveAction: string;
  cancelAction: string;
  emptyTitle: string;
  emptyDesc: string;
  loadSample: string;
  noMatchTitle: string;
  noMatchDesc: string;
  partySummaryTitle: string;
  partySummaryHint: string;
  allParties: string;
  validationName: string;
  validationNumbers: string;
  keepNameToggle: string;
  formulaNote: string;
  loadingSheets: string;
  loadingEntries: string;
  syncErrorTitle: string;
  workersDirectoryTitle: string;
  workersDirectoryHint: string;
  noWorkersYet: string;
  backToAllProfiles: string;
  openFullSheet: string;
  biodataTitle: string;
  editBiodata: string;
  saveBiodata: string;
  savedNotice: string;
  phoneLabel: string;
  phonePlaceholder: string;
  addressLabel: string;
  addressPlaceholder: string;
  roleNoteLabel: string;
  roleNotePlaceholder: string;
  periodAll: string;
  periodWeek: string;
  periodMonth: string;
  selectMonthLabel: string;
  monthlySummaryTitle: string;
  workerFileTitle: (name: string) => string;
  lifetimeStatsLabel: string;
  lastWorkedLabel: string;
  settingsTitle: string;
  languageLabel: string;
  themeLabel: string;
  themeLight: string;
  themeDark: string;
  accountLabel: string;
  toolsLabel: string;
  printCurrentView: string;
  useOfflineModeButton: string;
  offlineModeSubtitle: string;
  offlineModeBadge: string;
  offlineAccountNote: string;
  switchToGoogleSync: string;
  wheelModeLabel: string;
  keypadModeLabel: string;
  presetCodesLabel: string;
  savePresetButton: string;
  keepNumbersToggle: string;
  tapWheelNumberHint: string;
  adminPanelTitle: string;
  exportPdf: string;
  downloadMonthlyPdf: string;
  downloadDailyPdf: string;
  downloadPdfReadyLabel: string;
  makePaymentAction: string;
  payNowShort: string;
  paymentModalTitle: string;
  paymentAmountLabel: string;
  paymentDateLabel: string;
  paymentMethodLabel: string;
  paymentNoteLabel: string;
  paymentNotePlaceholder: string;
  savePaymentButton: string;
  savingPaymentButton: string;
  paymentSavedTitle: string;
  paymentSavedBanner: (name: string, amount: string) => string;
  sendFreeReceiptLabel: string;
  freeSmsNoCostNote: string;
  sendFreeSmsButton: string;
  sendWhatsAppButton: string;
  shareReceiptButton: string;
  copyReceiptButton: string;
  enableDeviceNotifButton: string;
  deviceNotifEnabledNotice: string;
  totalEarnedLabel: string;
  totalPaidLabel: string;
  remainingDueLabel: string;
  advancePaidLabel: string;
  paymentHistoryTitle: string;
  noPaymentsYet: string;
  notificationsTitle: string;
  noNotificationsYet: string;
  markAllRead: string;
  clearNotifications: string;
  validationPaymentAmount: string;
  fullDueButton: string;
  cashOnlyLabel: string;
  workDetailsForReceiptTitle: string;
  selectAllItems: string;
  selectTodayItems: string;
  clearSelectedItems: string;
  fillSelectedAmount: string;
  selectedWorkSummary: (sections: number, bricks: string, amount: string) => string;
  postToTelegramToggle: string;
  downloadChartPdf: string;
  downloadAllSheetsPdf: string;
  downloadSheetPdf: string;
  downloadWorkersPdf: string;
  downloadReceiptPdf: string;
  downloadFullLedgerPdf: string;
  pdfPreviewTitle: string;
  downloadPdfNow: string;
  sharePdfFile: string;
  pdfDownloadStartedNotice: string;
  pdfGenerating: string;
  pageOfLabel: (page: number, total: number) => string;
  paidBadgeLabel: string;
  partiallyPaidBadge: string;
  selectUnpaidItems: string;
  telegramSectionTitle: string;
  telegramTestButton: string;
  telegramSyncPendingButton: string;
  telegramConfiguredReady: string;
  telegramConfiguredMissing: string;
  telegramNeedGoogleSignIn: string;
  sendTextBeeSmsToggle: string;
  textBeeConfiguredReady: string;
  textBeeConfiguredMissing: string;
  textBeeSmsSentSuccess: string;
}

export const translations: Record<Language, TranslationStrings> = {
  bn: {
    brandTitle: 'ইটভাটা লেজার',
    print: 'প্রিন্ট',
    navDailyChart: 'দৈনিক চার্ট',
    navSheets: 'শিটসমূহ',
    navProfiles: 'প্রোফাইল',
    navAdmin: 'অ্যাডমিন',
    navSettings: 'সেটিংস',
    signInTitle: 'গুগল অ্যাকাউন্ট দিয়ে সাইন-ইন করুন',
    signInSubtitle:
      'প্রতিদিনের টালি শিট, স্বয়ংক্রিয় তারিখ, পাটি × লাইন হিসাব এবং প্রতিটি শ্রমিকের বায়োডাটা ও মাসিক ফাইল নিরাপদে Firebase ক্লাউডে সংরক্ষিত থাকবে।',
    signInButton: 'গুগল দিয়ে লগইন করুন',
    signingIn: 'লগইন হচ্ছে...',
    signOut: 'লগআউট',
    authErrorPrefix: 'লগইন ব্যর্থ:',
    savedSheetsTitle: 'সংরক্ষিত শিটসমূহ',
    newSheetButton: 'নতুন শিট',
    downloadAllCsv: 'সব শিটের CSV ফাইল',
    noSheetsYet: 'এখনো কোনো শিট সংরক্ষিত নেই। দৈনিক চার্টে হিসাব যোগ করুন বা "নতুন শিট" চাপুন।',
    sheetTitleLabel: 'শিটের নাম / শিফট',
    sheetTitlePlaceholder: 'যেমন: সকালের শিফট বা লাইন-১',
    sheetDateLabel: 'তারিখ',
    prevDay: 'আগের দিন',
    nextDay: 'পরের দিন',
    todayLabel: 'আজ',
    quickPickNamesLabel: 'সেভ করা নাম (ট্যাপ করে বাছুন)',
    yearLabel: 'বছর',
    monthLabel: 'মাস',
    dayLabel: 'তারিখ',
    weekdayLabel: 'বার',
    deleteSheetAction: 'শিট মুছুন',
    confirmDeleteSheet: 'মুছবেন?',
    importLocalBanner: (count) =>
      `এই ব্রাউজারে আগের ${count}টি লোকাল হিসাব পাওয়া গেছে। নতুন ক্লাউড শিট হিসেবে সেভ করতে চান?`,
    importLocalButton: 'ডাটাবেসে সেভ করুন',
    dismissImport: 'বাদ দিন',
    rateSettingLabel: 'ইটের দর (প্রতি ১,০০০ ইট)',
    ratePerThousandUnit: 'টাকা / ১,০০০',
    rateHint: 'দর পরিবর্তন করলে সব হিসাব স্বয়ংক্রিয়ভাবে আপডেট হবে',
    currencyUnit: 'টাকা',
    currencyShort: '৳',
    bricksUnit: 'ইট',
    formHeading: 'নতুন হিসাব যোগ করুন',
    nameLabel: 'নাম / বিবরণ',
    namePlaceholder: 'যেমন: বিষ্ণু',
    qty1Label: 'পাটি',
    qty1Placeholder: '১২',
    qty2Label: 'লাইন',
    qty2Placeholder: '২৫',
    addButton: 'যোগ করুন',
    previewLabel: 'তাৎক্ষণিক হিসাব',
    sheetTitle: 'টালি শিট',
    dailyPlateChartTitle: 'দৈনিক প্লেট চার্ট (নামভিত্তিক সারাংশ)',
    saveChartButton: 'চার্ট সেভ ও প্রোফাইল সিঙ্ক করুন',
    savingChartButton: 'সংরক্ষণ হচ্ছে...',
    chartSavedNotice: 'ডাটাবেসে সংরক্ষিত এবং সব শ্রমিকের প্রোফাইলে সিঙ্ক হয়েছে',
    entriesCount: (n) => `${n} লাইন`,
    sheetsCount: (n) => `${n}টি শিট`,
    workersCount: (n) => `${n} জন`,
    daysCount: (n) => `${n} দিন`,
    rateMeta: (rate) => `দর: ${rate} টাকা`,
    searchPlaceholder: 'নাম দিয়ে খুঁজুন...',
    searchWorkerPlaceholder: 'শ্রমিকের নাম বা ফোন খুঁজুন...',
    clearFilter: 'ফিল্টার সরান',
    copyText: 'কপি',
    copied: 'কপি হয়েছে',
    exportCsv: 'এক্সেল/CSV',
    clearAll: 'সব মুছুন',
    confirmClear: 'নিশ্চিত করুন',
    cancel: 'বাতিল',
    colDate: 'তারিখ ও বার',
    colName: 'নাম / বিবরণ',
    colCalc: 'পাটি × লাইন',
    colBricks: 'মোট ইট',
    colAmount: 'মোট টাকা',
    colCount: 'সারি',
    grandTotal: 'সর্বমোট',
    filteredTotal: 'ফিল্টারকৃত মোট',
    allEntriesTotal: 'সকল এন্ট্রির মোট',
    totalBricksLabel: 'সর্বমোট ইট',
    totalAmountLabel: 'সর্বমোট টাকা',
    editAction: 'সম্পাদনা',
    deleteAction: 'মুছুন',
    saveAction: 'সংরক্ষণ',
    cancelAction: 'বাতিল',
    emptyTitle: 'এই শিটে এখনো কোনো এন্ট্রি নেই',
    emptyDesc: 'উপরের ফর্মে নাম, পাটি এবং লাইন দিয়ে "যোগ করুন" বাটনে চাপুন।',
    loadSample: 'নমুনা হিসাব লোড করুন',
    noMatchTitle: 'কোনো মিল পাওয়া যায়নি',
    noMatchDesc: 'অন্য নাম লিখে খুঁজুন অথবা ফিল্টার সরান।',
    partySummaryTitle: 'নাম অনুযায়ী দৈনিক সারাংশ',
    partySummaryHint: 'যেকোনো নামে ট্যাপ করে তার বায়োডাটা ও মাসিক ফাইল দেখুন',
    allParties: 'সবাই',
    validationName: 'অনুগ্রহ করে নাম বা বিবরণ লিখুন।',
    validationNumbers: 'পাটি এবং লাইন উভয় সংখ্যা ০-এর চেয়ে বড় হতে হবে।',
    keepNameToggle: 'যোগ করার পর নাম রাখো',
    formulaNote: 'সূত্র: মোট ইট = পাটি × লাইন · টাকা = (মোট ইট ÷ ১০০০) × দর',
    loadingSheets: 'শিটগুলো লোড হচ্ছে...',
    loadingEntries: 'হিসাব লোড হচ্ছে...',
    syncErrorTitle: 'ডাটাবেস ত্রুটি',
    workersDirectoryTitle: 'শ্রমিক প্রোফাইল ডিরেক্টরি',
    workersDirectoryHint: 'যেকোনো শ্রমিকের নামে ট্যাপ করে তার বায়োডাটা, সাপ্তাহিক ও মাসিক হিসাব দেখুন',
    noWorkersYet: 'এখনো কোনো প্রোফাইল নেই। দৈনিক চার্টে এন্ট্রি যোগ করলে স্বয়ংক্রিয়ভাবে প্রোফাইল তৈরি হবে।',
    backToAllProfiles: 'সব প্রোফাইল',
    openFullSheet: 'দৈনিক চার্টে খুলুন',
    biodataTitle: 'শ্রমিকের বায়োডাটা',
    editBiodata: 'সম্পাদনা',
    saveBiodata: 'সেভ করুন',
    savedNotice: 'সংরক্ষিত',
    phoneLabel: 'মোবাইল নম্বর',
    phonePlaceholder: '017xxxxxxxx',
    addressLabel: 'ঠিকানা',
    addressPlaceholder: 'গ্রাম, উপজেলা',
    roleNoteLabel: 'কাজের ধরন / নোট',
    roleNotePlaceholder: 'যেমন: ইট কাটার মিস্ত্রি',
    periodAll: 'সব',
    periodWeek: 'সাপ্তাহিক (৭ দিন)',
    periodMonth: 'মাসিক',
    selectMonthLabel: 'মাস নির্বাচন করুন',
    monthlySummaryTitle: 'মাস অনুযায়ী হিসাব',
    workerFileTitle: (name) => `${name}-এর ফাইল`,
    lifetimeStatsLabel: 'মোট দিন',
    lastWorkedLabel: 'সর্বশেষ কাজ',
    settingsTitle: 'অ্যাপ সেটিংস ও অ্যাকাউন্ট',
    languageLabel: 'ভাষা নির্বাচন করুন',
    themeLabel: 'রাতের মোড (নাইট থিম)',
    themeLight: 'দিনের আলো',
    themeDark: 'রাতের মোড',
    accountLabel: 'অ্যাকাউন্ট ও ব্যাকআপ',
    toolsLabel: 'প্রিন্ট ও রিপোর্ট',
    printCurrentView: 'বর্তমান পৃষ্ঠা প্রিন্ট করুন',
    useOfflineModeButton: 'ইন্টারনেট ছাড়া অফলাইনে ব্যবহার করুন',
    offlineModeSubtitle: 'কোনো লগইন ছাড়াই ফোনের মেমোরিতে শিট ও প্রোফাইল সেভ থাকবে',
    offlineModeBadge: 'অফলাইন লোকাল মোড',
    offlineAccountNote: 'সব হিসাব আপনার ডিভাইসে সুরক্ষিত আছে। চাইলে গুগল অ্যাকাউন্টে লগইন করতে পারেন।',
    switchToGoogleSync: 'গুগল অ্যাকাউন্ট দিয়ে লগইন করুন',
    wheelModeLabel: 'চাকা (Wheel)',
    keypadModeLabel: 'কিবোর্ড',
    presetCodesLabel: 'সেভ করা কোড / সংখ্যা',
    savePresetButton: '+ কোড সেভ',
    keepNumbersToggle: 'যোগ করার পর সংখ্যা রাখো',
    tapWheelNumberHint: 'চাকা ঘোরান বা মাঝের সংখ্যায় ট্যাপ করে লিখুন',
    adminPanelTitle: 'অ্যাডমিন প্যানেল ও সকল ডেটা',
    exportPdf: 'পিডিএফ',
    downloadMonthlyPdf: 'মাসিক লিস্ট পিডিএফ',
    downloadDailyPdf: 'দৈনিক সব লিস্ট পিডিএফ',
    downloadPdfReadyLabel: 'PDF ডাউনলোড লিংক তৈরি হয়েছে — সেভ করতে নিচের লিংকে ট্যাপ করুন:',
    makePaymentAction: 'নগদ পেমেন্ট দিন',
    payNowShort: 'পেমেন্ট',
    paymentModalTitle: 'নগদ পেমেন্ট ও WhatsApp রসিদ',
    paymentAmountLabel: 'নগদ পেমেন্টের পরিমাণ (টাকা)',
    paymentDateLabel: 'পেমেন্টের তারিখ',
    paymentMethodLabel: 'পেমেন্ট মাধ্যম',
    paymentNoteLabel: 'কিসের জন্য পেমেন্ট / নোট',
    paymentNotePlaceholder: 'যেমন: সকালের শিফট, ১-২ নং সেকশনের ইটের বিল',
    savePaymentButton: 'নগদ পেমেন্ট সেভ ও রসিদ দেখুন',
    savingPaymentButton: 'সেভ হচ্ছে...',
    paymentSavedTitle: 'নগদ পেমেন্ট সম্পন্ন হয়েছে',
    paymentSavedBanner: (name, amount) => `${name}-কে ${amount} টাকা নগদ পেমেন্ট সেভ হয়েছে`,
    sendFreeReceiptLabel: 'কত টাকা, কত ইট ও কোন সেকশনের হিসাব—সরাসরি WhatsApp বা SMS-এ পাঠান:',
    freeSmsNoCostNote:
      'অ্যাপ থেকে কোনো টাকা কাটবে না — সরাসরি WhatsApp বা ফোনের SMS অ্যাপে বিস্তারিত রসিদ পাঠান।',
    sendFreeSmsButton: 'ফোনের SMS-এ পাঠান',
    sendWhatsAppButton: 'ডাইরেক্ট WhatsApp-এ পাঠান',
    shareReceiptButton: 'শেয়ার করুন',
    copyReceiptButton: 'রসিদ কপি',
    enableDeviceNotifButton: 'ডিভাইস নোটিফিকেশন চালু করুন',
    deviceNotifEnabledNotice: 'ডিভাইস নোটিফিকেশন চালু আছে',
    totalEarnedLabel: 'মোট হিসাব',
    totalPaidLabel: 'মোট পরিশোধ',
    remainingDueLabel: 'বাকি পাওনা',
    advancePaidLabel: 'অগ্রিম জমা',
    paymentHistoryTitle: 'নগদ পেমেন্টের বিবরণ (রসিদ)',
    noPaymentsYet: 'এখনো কোনো পেমেন্ট রেকর্ড করা হয়নি।',
    notificationsTitle: 'পেমেন্ট নোটিফিকেশন',
    noNotificationsYet: 'এখনো কোনো পেমেন্ট নোটিফিকেশন নেই।',
    markAllRead: 'সব পড়া হয়েছে',
    clearNotifications: 'সব মুছুন',
    validationPaymentAmount: 'অনুগ্রহ করে ০-এর চেয়ে বড় পেমেন্টের পরিমাণ লিখুন।',
    fullDueButton: 'সম্পূর্ণ বাকি',
    cashOnlyLabel: 'নগদ টাকা',
    workDetailsForReceiptTitle: 'কত ইট ও কোন সেকশনের জন্য পেমেন্ট (রসিদে যাবে)',
    selectAllItems: 'সবগুলো',
    selectTodayItems: 'আজকের',
    clearSelectedItems: 'সব বাদ',
    fillSelectedAmount: 'নির্বাচিত বিল বসান',
    selectedWorkSummary: (sections, bricks, amount) =>
      `নির্বাচিত: ${sections}টি সেকশন · ${bricks} ইট = ${amount} টাকা`,
    postToTelegramToggle: 'টেলিগ্রাম চ্যানেলে পাঠান',
    downloadChartPdf: 'চার্ট পিডিএফ',
    downloadAllSheetsPdf: 'সব শিটের পিডিএফ',
    downloadSheetPdf: 'শিট পিডিএফ',
    downloadWorkersPdf: 'সব শ্রমিকের পিডিএফ',
    downloadReceiptPdf: 'রসিদ পিডিএফ',
    downloadFullLedgerPdf: 'সম্পূর্ণ লেজার পিডিএফ',
    pdfPreviewTitle: 'পিডিএফ প্রিভিউ ও ডাউনলোড',
    downloadPdfNow: 'পিডিএফ ডাউনলোড করুন',
    sharePdfFile: 'শেয়ার / ফোনে সেভ',
    pdfDownloadStartedNotice:
      'পিডিএফ ডাউনলোড শুরু হয়েছে। মোবাইলে বা APK-তে সরাসরি সেভ করতে "শেয়ার / ফোনে সেভ" বাটনেও ট্যাপ করতে পারেন।',
    pdfGenerating: 'পিডিএফ তৈরি হচ্ছে...',
    pageOfLabel: (page, total) => `পৃষ্ঠা ${page} / ${total}`,
    paidBadgeLabel: 'পেমেন্ট হয়েছে',
    partiallyPaidBadge: 'আংশিক পেমেন্ট',
    selectUnpaidItems: 'বাকিগুলো',
    telegramSectionTitle: 'টেলিগ্রাম চ্যানেল অটো-পোস্ট',
    telegramTestButton: 'টেলিগ্রাম টেস্ট মেসেজ পাঠান',
    telegramSyncPendingButton: 'অপেক্ষমাণ পোস্ট পাঠান',
    telegramConfiguredReady: 'টেলিগ্রাম বট চালু আছে (সার্ভার বা সরাসরি অ্যাপ মোড)',
    telegramConfiguredMissing:
      'টেলিগ্রাম বট টোকেন ও চ্যানেল আইডি এখনো সেট করা নেই — নিচের এডমিন প্যানেলে দিন',
    telegramNeedGoogleSignIn:
      'টেলিগ্রামে পোস্ট করতে ইন্টারনেট সংযোগ ও বট টোকেন যাচাই করুন।',
    sendTextBeeSmsToggle: 'TextBee SMS গেটওয়ের মাধ্যমে ফোনে SMS পাঠান',
    textBeeConfiguredReady: 'TextBee SMS API চালু আছে',
    textBeeConfiguredMissing: 'TextBee API Key এখনো সেট করা নেই (এডমিন প্যানেলে দিন)',
    textBeeSmsSentSuccess: 'SMS সফলভাবে পাঠানো হয়েছে!',
  },
  en: {
    brandTitle: 'Brick Kiln Ledger',
    print: 'Print',
    navDailyChart: 'Daily Chart',
    navSheets: 'Sheets',
    navProfiles: 'Profiles',
    navAdmin: 'Admin',
    navSettings: 'Settings',
    signInTitle: 'Sign in with your Google account',
    signInSubtitle:
      'Every daily tally sheet, automatic date, Pati × Line entry, and individual worker biodata & monthly file is saved safely in Firebase.',
    signInButton: 'Sign in with Google',
    signingIn: 'Signing in...',
    signOut: 'Sign out',
    authErrorPrefix: 'Sign-in failed:',
    savedSheetsTitle: 'Saved Sheets',
    newSheetButton: 'New Sheet',
    downloadAllCsv: 'Download All Sheets CSV',
    noSheetsYet: 'No sheets saved yet. Add entries on the Daily Chart or tap "New Sheet".',
    sheetTitleLabel: 'Sheet Name / Shift',
    sheetTitlePlaceholder: 'e.g. Morning Shift',
    sheetDateLabel: 'Date',
    prevDay: 'Previous day',
    nextDay: 'Next day',
    todayLabel: 'Today',
    quickPickNamesLabel: 'Saved names (tap to select)',
    yearLabel: 'Year',
    monthLabel: 'Month',
    dayLabel: 'Date',
    weekdayLabel: 'Day',
    deleteSheetAction: 'Delete sheet',
    confirmDeleteSheet: 'Delete?',
    importLocalBanner: (count) =>
      `Found ${count} previous local entries in this browser. Save them as a new cloud sheet.`,
    importLocalButton: 'Save to Database',
    dismissImport: 'Dismiss',
    rateSettingLabel: 'Rate (per 1,000 bricks)',
    ratePerThousandUnit: 'Tk / 1,000',
    rateHint: 'Changing the rate recalculates all entries automatically',
    currencyUnit: 'Tk',
    currencyShort: '৳',
    bricksUnit: 'bricks',
    formHeading: 'Add New Entry',
    nameLabel: 'Name / Description',
    namePlaceholder: 'e.g. VISHNU',
    qty1Label: 'Pati',
    qty1Placeholder: '12',
    qty2Label: 'Line',
    qty2Placeholder: '25',
    addButton: 'Add',
    previewLabel: 'Live preview',
    sheetTitle: 'Tally Sheet',
    dailyPlateChartTitle: 'Full Day Chart (All Names Summary)',
    saveChartButton: 'Save Chart & Sync Profiles',
    savingChartButton: 'Saving...',
    chartSavedNotice: 'Saved and synced to all worker profiles',
    entriesCount: (n) => `${n} ${n === 1 ? 'line' : 'lines'}`,
    sheetsCount: (n) => `${n} ${n === 1 ? 'sheet' : 'sheets'}`,
    workersCount: (n) => `${n} ${n === 1 ? 'person' : 'people'}`,
    daysCount: (n) => `${n} ${n === 1 ? 'day' : 'days'}`,
    rateMeta: (rate) => `Rate: ${rate} Tk`,
    searchPlaceholder: 'Filter by name...',
    searchWorkerPlaceholder: 'Search profiles by name or phone...',
    clearFilter: 'Clear filter',
    copyText: 'Copy',
    copied: 'Copied',
    exportCsv: 'CSV',
    clearAll: 'Clear',
    confirmClear: 'Confirm',
    cancel: 'Cancel',
    colDate: 'Date & Day',
    colName: 'Name / Description',
    colCalc: 'Pati × Line',
    colBricks: 'Bricks',
    colAmount: 'Amount',
    colCount: 'Rows',
    grandTotal: 'Grand Total',
    filteredTotal: 'Filtered Total',
    allEntriesTotal: 'All entries total',
    totalBricksLabel: 'Total Bricks',
    totalAmountLabel: 'Total Amount',
    editAction: 'Edit',
    deleteAction: 'Delete',
    saveAction: 'Save',
    cancelAction: 'Cancel',
    emptyTitle: 'No entries in this sheet yet',
    emptyDesc: 'Enter a name, Pati, and Line above and tap Add.',
    loadSample: 'Load sample rows',
    noMatchTitle: 'No matching entries found',
    noMatchDesc: 'Try a different name or clear the filter.',
    partySummaryTitle: 'Daily Summary by Name',
    partySummaryHint: 'Tap any name to open their biodata & monthly file',
    allParties: 'All',
    validationName: 'Please enter a name or description.',
    validationNumbers: 'Pati and Line must both be greater than 0.',
    keepNameToggle: 'Keep name after adding',
    formulaNote: 'Formula: Bricks = Pati × Line · Amount = (Bricks ÷ 1000) × Rate',
    loadingSheets: 'Loading sheets...',
    loadingEntries: 'Loading entries...',
    syncErrorTitle: 'Database Error',
    workersDirectoryTitle: 'Worker Profiles',
    workersDirectoryHint: 'Tap any person to view their biodata, weekly, and monthly file',
    noWorkersYet: 'No profiles yet. Add entries in Daily Chart and save to create profiles.',
    backToAllProfiles: 'All Profiles',
    openFullSheet: 'Open in Daily Chart',
    biodataTitle: 'Worker Biodata',
    editBiodata: 'Edit',
    saveBiodata: 'Save',
    savedNotice: 'Saved',
    phoneLabel: 'Phone',
    phonePlaceholder: '017xxxxxxxx',
    addressLabel: 'Address',
    addressPlaceholder: 'Village, Upazila',
    roleNoteLabel: 'Role / Note',
    roleNotePlaceholder: 'e.g. Brick maker',
    periodAll: 'All',
    periodWeek: 'Week (7d)',
    periodMonth: 'Monthly',
    selectMonthLabel: 'Select Month',
    monthlySummaryTitle: 'Monthly Breakdown',
    workerFileTitle: (name) => `${name} File`,
    lifetimeStatsLabel: 'Total Days',
    lastWorkedLabel: 'Last Active',
    settingsTitle: 'Settings & Account',
    languageLabel: 'Language',
    themeLabel: 'Night Mode',
    themeLight: 'Light',
    themeDark: 'Night',
    accountLabel: 'Account & Backup',
    toolsLabel: 'Print & Export',
    printCurrentView: 'Print Current View',
    useOfflineModeButton: 'Use Offline (No Login)',
    offlineModeSubtitle: 'Saves all sheets and worker profiles directly on your phone without internet',
    offlineModeBadge: 'Offline Local Mode',
    offlineAccountNote: 'Your ledger is saved directly on this device. You can sign in with Google anytime.',
    switchToGoogleSync: 'Sign in with Google',
    wheelModeLabel: 'Wheel',
    keypadModeLabel: 'Keypad',
    presetCodesLabel: 'Saved Codes / Presets',
    savePresetButton: '+ Save Code',
    keepNumbersToggle: 'Keep numbers after adding',
    tapWheelNumberHint: 'Scroll wheel or tap center number to type',
    adminPanelTitle: 'Admin Panel & All Data',
    exportPdf: 'PDF',
    downloadMonthlyPdf: 'Monthly List PDF',
    downloadDailyPdf: 'Full Daily List PDF',
    downloadPdfReadyLabel: 'PDF download link ready — tap below to save:',
    makePaymentAction: 'Pay Cash',
    payNowShort: 'Pay',
    paymentModalTitle: 'Cash Payment & WhatsApp Receipt',
    paymentAmountLabel: 'Cash Payment Amount (Tk)',
    paymentDateLabel: 'Payment Date',
    paymentMethodLabel: 'Payment Method',
    paymentNoteLabel: 'Payment Details / Section Note',
    paymentNotePlaceholder: 'e.g. Morning shift bricks, Sections 1-2 bill',
    savePaymentButton: 'Save Cash Payment & View Receipt',
    savingPaymentButton: 'Saving...',
    paymentSavedTitle: 'Cash Payment Recorded',
    paymentSavedBanner: (name, amount) => `Recorded ${amount} Tk cash payment for ${name}`,
    sendFreeReceiptLabel: 'Send full amount, brick & section details directly via WhatsApp or SMS:',
    freeSmsNoCostNote:
      'No extra gateway fee — sends full itemized brick & section details via WhatsApp or Phone SMS.',
    sendFreeSmsButton: 'Send via Phone SMS',
    sendWhatsAppButton: 'Send Direct on WhatsApp',
    shareReceiptButton: 'Share',
    copyReceiptButton: 'Copy Receipt',
    enableDeviceNotifButton: 'Enable Device Notifications',
    deviceNotifEnabledNotice: 'Device notifications enabled',
    totalEarnedLabel: 'Total Billed',
    totalPaidLabel: 'Total Paid',
    remainingDueLabel: 'Remaining Due',
    advancePaidLabel: 'Advance Paid',
    paymentHistoryTitle: 'Cash Payment History & Receipts',
    noPaymentsYet: 'No payments recorded yet.',
    notificationsTitle: 'Payment Notifications',
    noNotificationsYet: 'No payment notifications yet.',
    markAllRead: 'Mark all read',
    clearNotifications: 'Clear',
    validationPaymentAmount: 'Please enter a payment amount greater than 0.',
    fullDueButton: 'Full Due',
    cashOnlyLabel: 'Cash Only',
    workDetailsForReceiptTitle: 'Bricks & Sections Included in Receipt',
    selectAllItems: 'All',
    selectTodayItems: 'Today',
    clearSelectedItems: 'None',
    fillSelectedAmount: 'Use Selected Bill',
    selectedWorkSummary: (sections, bricks, amount) =>
      `Selected: ${sections} sections · ${bricks} bricks = ${amount} Tk`,
    postToTelegramToggle: 'Post to Telegram channel',
    downloadChartPdf: 'Chart PDF',
    downloadAllSheetsPdf: 'All Sheets PDF',
    downloadSheetPdf: 'Sheet PDF',
    downloadWorkersPdf: 'All Workers PDF',
    downloadReceiptPdf: 'Receipt PDF',
    downloadFullLedgerPdf: 'Full Ledger PDF',
    pdfPreviewTitle: 'PDF Preview & Download',
    downloadPdfNow: 'Download PDF',
    sharePdfFile: 'Share / Save File',
    pdfDownloadStartedNotice:
      'PDF download started. On mobile/APK, you can also use "Share / Save File" to save directly.',
    pdfGenerating: 'Generating PDF...',
    pageOfLabel: (page, total) => `Page ${page} of ${total}`,
    paidBadgeLabel: 'Paid',
    partiallyPaidBadge: 'Part Paid',
    selectUnpaidItems: 'Unpaid',
    telegramSectionTitle: 'Telegram Channel Auto-Post',
    telegramTestButton: 'Send Telegram Test Message',
    telegramSyncPendingButton: 'Sync Pending Posts',
    telegramConfiguredReady: 'Telegram Bot is configured on server',
    telegramConfiguredMissing:
      'TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL_ID are not set in server Secrets yet',
    telegramNeedGoogleSignIn:
      'Sign in with Google to publish posts to your Telegram channel.',
    sendTextBeeSmsToggle: 'Send SMS via TextBee Gateway',
    textBeeConfiguredReady: 'TextBee SMS API configured',
    textBeeConfiguredMissing: 'TEXTBEE_API_KEY missing in server env',
    textBeeSmsSentSuccess: 'TextBee SMS sent successfully!',
  },
};

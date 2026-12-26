"use client";

import React, { useState } from "react";
import { useApp } from "@/context/AppContext";
import { Bell, ScanLine, Clock, Calendar, ArrowLeftRight, Activity, ArrowLeft, Coffee, Lock, MapPin, CheckCircle, XCircle, AlertTriangle, LogOut, Plus, FileText, Send, User, Award, Navigation, HelpCircle } from "lucide-react";
import Link from "next/link";
import PullToRefresh from "@/components/PullToRefresh";
import WheelPicker from "@/components/WheelPicker";
import { useRouter } from "next/navigation";
import { clearAuthSessionCookie } from "@/utils/authCookie";
import { isWebAuthnSupported, getRpId } from "@/utils/biometrics";

const LiveClock = () => {
  const [time, setTime] = useState("");
  React.useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTime(now.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <span className="text-2xl font-black text-[#7c4831] font-mono tracking-widest leading-none">
      {time || "07:30:00"}
    </span>
  );
};

const parseTimeToFloat = (timeStr: string) => {
  if (!timeStr) return 0;
  const parts = timeStr.split(":");
  return parseFloat(parts[0]) + (parts[1] ? parseFloat(parts[1]) / 60 : 0);
};


const getPrimaryShiftCategoryKey = (startTime: string, endTime: string): "sang" | "chieu" | "toi" | "khuya" => {
  if (!startTime) return "sang";
  const sStart = parseTimeToFloat(startTime);
  let sEnd = endTime ? parseTimeToFloat(endTime) : sStart + 4;
  const isOvernight = sEnd <= sStart;
  if (isOvernight) sEnd += 24;

  const categories: Array<{ key: "sang" | "chieu" | "toi" | "khuya"; start: number; end: number }> = [
    { key: "sang", start: 6, end: 12 },
    { key: "chieu", start: 12, end: 18 },
    { key: "toi", start: 18, end: 24 },
    { key: "khuya", start: 24, end: 30 }
  ];

  let bestKey: "sang" | "chieu" | "toi" | "khuya" = "sang";
  let maxOverlap = -1;

  for (const cat of categories) {
    let overlap = Math.max(0, Math.min(sEnd, cat.end) - Math.max(sStart, cat.start));
    if (cat.key === "khuya" && sStart < 6) {
      overlap += Math.max(0, Math.min(sEnd, 6) - Math.max(sStart, 0));
    }
    if (overlap > maxOverlap) {
      maxOverlap = overlap;
      bestKey = cat.key;
    } else if (overlap === maxOverlap && maxOverlap > 0) {
      const inCat = (sStart >= cat.start && sStart < cat.end) || 
                    (cat.key === "khuya" && (sStart < 6 || (sStart >= 24 && sStart < 30)));
      if (inCat) bestKey = cat.key;
    }
  }

  if (maxOverlap <= 0) {
    if (sStart >= 6 && sStart < 12) return "sang";
    if (sStart >= 12 && sStart < 18) return "chieu";
    if (sStart >= 18 && sStart < 24) return "toi";
    return "khuya";
  }

  return bestKey;
};


const getVisualEventsForDay = (eventsList: any[], dayDateStr: string) => {
  if (!eventsList) return [];
  const d = new Date(dayDateStr);
  d.setDate(d.getDate() - 1);
  const prevDateStr = d.toISOString().split('T')[0];

  const list: any[] = [];
  eventsList.forEach((e: any) => {
    const startVal = parseTimeToFloat(e.startTime);
    const endVal = parseTimeToFloat(e.endTime);
    const isOvernight = endVal < startVal;

    if (e.date === dayDateStr) {
      if (isOvernight) {
        list.push({
          ...e,
          startTime: e.startTime,
          endTime: "24:00",
          origStartTime: e.startTime,
          origEndTime: e.endTime
        });
      } else {
        list.push({
          ...e,
          startTime: e.startTime,
          endTime: e.endTime
        });
      }
    } else if (e.date === prevDateStr && isOvernight) {
      list.push({
        ...e,
        startTime: "00:00",
        endTime: e.endTime,
        origStartTime: e.startTime,
        origEndTime: e.endTime
      });
    }
  });
  return list;
};

const getLayoutedEvents = (events: any[]) => {
  const sorted = [...events].sort((a, b) => parseTimeToFloat(a.startTime) - parseTimeToFloat(b.startTime));
  const columns: any[][] = [];

  for (const event of sorted) {
    let placed = false;
    const eventStart = parseTimeToFloat(event.startTime);

    for (const col of columns) {
      const lastEvent = col[col.length - 1];
      const lastEnd = parseTimeToFloat(lastEvent.endTime);

      if (eventStart >= lastEnd) {
        col.push(event);
        placed = true;
        break;
      }
    }

    if (!placed) {
      columns.push([event]);
    }
  }

  const result: any[] = [];
  const totalCols = columns.length;
  columns.forEach((col, colIdx) => {
    col.forEach(event => {
      result.push({
        ...event,
        left: (colIdx / totalCols) * 100,
        width: (1 / totalCols) * 100
      });
    });
  });
  return result;
};

export default function StaffPortal() {
  const { activeBrand, activeLocation, activeStaff: contextActiveStaff, selectBrandAndLocation, locations, loginStaff, logoutStaff, timekeeping, clockInStaff, clockOutStaff, shifts, registerShift, requests, submitRequest, logs, addPointsToCustomer, customers, notifications, markNotificationAsRead, subscribeUserToPush, getDeviceSubscriptions, testPushNotification, getCurrentPushEndpoint, showPushNotificationPrompt, setShowPushNotificationPrompt } = useApp() as any;

  const [managerNote, setManagerNote] = React.useState("");
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      setManagerNote(localStorage.getItem("moods_manager_note") || "");
    }
  }, []);

  const [localStaff, setLocalStaff] = useState<any>(null);
  const [tab, setTab] = useState<"scan" | "attend" | "schedule" | "requests" | "logs" | "profile">("scan");
  const [pName, setPName] = useState("");
  const [saved, setSaved] = useState(false);
  const [currentYear, setCurrentYear] = useState(2026);
  const [currentMonth, setCurrentMonth] = useState(5); // June (0-indexed)
  const [oldPin, setOldPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [pPhone, setPPhone] = useState("");
  const [profileEditPerms, setProfileEditPerms] = useState<{
    fullName: boolean;
    phoneNumber: boolean;
    pin: boolean;
  }>({
    fullName: true,
    phoneNumber: false,
    pin: true,
  });
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);

  const router = useRouter();

  const fetchLatestStaffProfile = async (targetId?: string) => {
    const sId = targetId || activeStaff?.id;
    if (!sId) return;
    try {
      const locId = activeStaff?.locationId || activeLocation?.id || "";
      const phoneParam = encodeURIComponent(activeStaff?.phoneNumber || activeStaff?.phone || "");
      const res = await fetch(`${getApiBaseUrl()}/api/auth/staff/profile?userId=${encodeURIComponent(sId)}&phone=${phoneParam}&locationId=${encodeURIComponent(locId)}`);
      if (res.ok) {
        const fresh = await res.json();
        if (fresh?.editableFields) {
          setProfileEditPerms({
            fullName: fresh.editableFields.fullName ?? true,
            phoneNumber: fresh.editableFields.phoneNumber ?? false,
            pin: fresh.editableFields.pin ?? true,
          });
        }
        if (fresh && fresh.id) {
          setLocalStaff((prev: any) => {
            const updated = {
              ...(prev || {}),
              id: fresh.id,
              name: fresh.fullName || prev?.name,
              fullName: fresh.fullName || prev?.fullName,
              phone: fresh.phoneNumber || prev?.phone,
              phoneNumber: fresh.phoneNumber || prev?.phoneNumber,
              role: fresh.roleName || prev?.role,
              roleName: fresh.roleName || prev?.roleName,
              roleId: fresh.roleId || prev?.roleId,
              hourlyWage: Number(fresh.hourlyWage),
              locationId: fresh.locationId || prev?.locationId,
              locationName: fresh.locationName || prev?.locationName
            };
            if (typeof window !== "undefined") {
              localStorage.setItem("moods_active_staff", JSON.stringify(updated));
            }
            return updated;
          });
        }
      }
    } catch (e) {
      console.error("Failed to fetch fresh staff profile:", e);
    }
  };

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("moods_active_staff");
      const storedUser = localStorage.getItem("moods_auth_user");
      
      if (!stored && !storedUser) {
        // Chưa đăng nhập, đá văng ra trang chủ (login)
        router.push("/");
        return;
      }

      setIsAuthChecking(false);

      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          setLocalStaff(parsed);
          if (parsed && parsed.id) {
            fetchLatestStaffProfile(parsed.id);
          }
        } catch {
          setLocalStaff(null);
        }
      } else {
        setLocalStaff(contextActiveStaff);
        if (contextActiveStaff?.id) {
          fetchLatestStaffProfile(contextActiveStaff.id);
        }
      }
    }
  }, [contextActiveStaff, router]);

  const activeStaff = localStaff || contextActiveStaff;

  // Tự động đồng bộ chi nhánh của nhân viên khi đăng nhập
  React.useEffect(() => {
    if (activeStaff?.locationId && activeLocation && activeLocation.id !== activeStaff.locationId && locations?.length > 0) {
      const matchedLoc = locations.find((l: any) => l.id === activeStaff.locationId);
      if (matchedLoc && selectBrandAndLocation) {
        selectBrandAndLocation(matchedLoc.brandId, matchedLoc.id);
      }
    }
  }, [activeStaff?.locationId, activeLocation?.id, locations]);

  // So khớp ca làm việc thông minh: ưu tiên userId, fallback số điện thoại nếu lệch phiên ID
  const isMyShift = React.useCallback((s: any) => {
    if (!s || !activeStaff) return false;
    if (s.userId && activeStaff.id && s.userId === activeStaff.id) return true;
    const myPhone = (activeStaff.phoneNumber || activeStaff.phone || "").replace(/\D/g, "");
    const shiftPhone = (s.staffPhone || "").replace(/\D/g, "");
    if (myPhone && shiftPhone && myPhone === shiftPhone) return true;
    return false;
  }, [activeStaff]);

  React.useEffect(() => {
    if (tab === "profile" && activeStaff?.id) {
      fetchLatestStaffProfile(activeStaff.id);
    }
  }, [tab]);

  React.useEffect(() => {
    if (activeStaff?.id && activeLocation?.id) {
      fetchLatestStaffProfile(activeStaff.id);
    }
  }, [activeLocation?.id]);

  const getApiBaseUrl = () => {
    if (typeof window !== "undefined") {
      const hostname = window.location.hostname;
      if (hostname.includes("localhost") || hostname.includes("127.0.0.1") || hostname.endsWith(".test")) {
        return "http://localhost:5078";
      }
      return ""; // Use Next.js rewrites to proxy /api directly
    }
    return "http://127.0.0.1:5078"; // SSR fallback
  };

  const getRpId = () => {
    if (typeof window === "undefined") return "localhost";
    return window.location.hostname;
  };

  const handleRegisterBiometricDirectly = async () => {
    if (typeof window === "undefined") return;
    const check = isWebAuthnSupported();
    if (!check.supported) {
      alert(check.reason || "Thiết bị hoặc trình duyệt không hỗ trợ bảo mật sinh trắc học.");
      return;
    }

    const phone = activeStaff?.phone || "";
    if (!phone) {
      alert("Không tìm thấy thông tin tài khoản nhân sự!");
      return;
    }

    try {
      const randomChallenge = new Uint8Array(32);
      window.crypto.getRandomValues(randomChallenge);
      const userId = new TextEncoder().encode(phone);

      const publicKeyCredentialCreationOptions: PublicKeyCredentialCreationOptions = {
        challenge: randomChallenge,
        rp: {
          name: "The Moods Specialty Coffee",
          id: getRpId(),
        },
        user: {
          id: userId,
          name: phone,
          displayName: activeStaff.name || phone,
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },   // ES256
          { type: "public-key", alg: -257 }  // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          userVerification: "preferred",
          residentKey: "preferred",
          requireResidentKey: false,
        },
        timeout: 60000,
        attestation: "none"
      };

      const credential = await navigator.credentials.create({
        publicKey: publicKeyCredentialCreationOptions
      }) as PublicKeyCredential;

      if (credential) {
        const rawIdArray = Array.from(new Uint8Array(credential.rawId));
        const bioKey = JSON.stringify(rawIdArray);

        // Gọi API setup-biometric
        const res = await fetch(`${getApiBaseUrl()}/api/auth/staff/setup-biometric`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phoneNumber: phone, biometricKey: bioKey, locationId: activeStaff?.locationId || activeLocation?.id || "govap-branch" }) // Staff-per-Branch
        });
        if (res.ok) {
          console.log("Biometric linked to DB successfully");
        }

        localStorage.setItem(`moods_bio_cred_${phone}`, bioKey);
        localStorage.setItem(`moods_bio_${phone}`, "enabled");
        alert("Kích hoạt sinh trắc học (vân tay / Face ID) thành công cho thiết bị này!");
      }
    } catch (err: any) {
      console.error(err);
      if (err.name !== "NotAllowedError" && err.name !== "AbortError") {
        alert("Kích hoạt sinh trắc học không thành công: " + (err.message || ""));
      }
    }
  };

  React.useEffect(() => {
    if (activeStaff) {
      setPName(activeStaff.fullName || activeStaff.name || "");
      setPPhone(activeStaff.phoneNumber || activeStaff.phone || "");
    }
  }, [activeStaff]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    if (!profileEditPerms.fullName && !profileEditPerms.phoneNumber) {
      return;
    }

    const payload: Record<string, any> = {
      id: activeStaff.id,
      locationId: activeStaff?.locationId || activeLocation?.id || "",
    };
    if (profileEditPerms.fullName) {
      payload.fullName = pName.trim();
    }
    if (profileEditPerms.phoneNumber) {
      payload.phoneNumber = pPhone.trim();
    }

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/staff/update-profile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setProfileError(data.message || "Không thể cập nhật hồ sơ!");
        return;
      }

      if (data?.editableFields) {
        setProfileEditPerms({
          fullName: data.editableFields.fullName ?? true,
          phoneNumber: data.editableFields.phoneNumber ?? false,
          pin: data.editableFields.pin ?? true,
        });
      }

      const updatedStaff = {
        ...activeStaff,
        name: data.fullName || activeStaff.name,
        fullName: data.fullName || activeStaff.fullName,
        phone: data.phoneNumber || activeStaff.phone,
        phoneNumber: data.phoneNumber || activeStaff.phoneNumber,
      };
      if (typeof window !== "undefined") {
        localStorage.setItem("moods_active_staff", JSON.stringify(updatedStaff));
      }
      setLocalStaff(updatedStaff);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      console.error("Error saving profile to backend:", err);
      setProfileError("Lỗi kết nối máy chủ khi lưu hồ sơ!");
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (oldPin.length !== 6 || isNaN(Number(oldPin)) || newPin.length !== 6 || isNaN(Number(newPin))) {
      alert("Mã PIN phải gồm đúng 6 chữ số!");
      return;
    }
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/staff/change-pin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumber: activeStaff?.phone || activeStaff?.phoneNumber || "",
          oldPin: oldPin,
          newPin: newPin,
          locationId: activeStaff?.locationId || activeLocation?.id || "govap-branch" // Staff-per-Branch
        })
      });
      const data = await res.json();
      if (res.ok) {
        alert("Đổi mã PIN thành công!");
        setOldPin("");
        setNewPin("");
      } else {
        alert(data.message || "Đổi mã PIN thất bại!");
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối máy chủ khi đổi mã PIN!");
    }
  };

  const handleLogout = () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem("moods_active_staff");
      localStorage.removeItem("moods_auth_user");
    }
    clearAuthSessionCookie();
    logoutStaff?.();
    window.location.href = "/";
  };

  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [isScanningSimulated, setIsScanningSimulated] = useState(false);

  React.useEffect(() => {
    const handleResize = () => {
      if (window.innerHeight < 550) {
        setIsKeyboardOpen(true);
      } else {
        setIsKeyboardOpen(false);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const triggerMockScan = () => {
    if (isScanningSimulated) return;
    setIsScanningSimulated(true);
    setTimeout(() => {
      setIsScanningSimulated(false);
      const mockPhones = ["0912345678", "0987654321", "0909090909"];
      const randomPhone = mockPhones[Math.floor(Math.random() * mockPhones.length)];
      const randomBill = (Math.floor(Math.random() * 4) + 1) * 50000 + 25000;
      setScanPhone(randomPhone);
      setBillAmt(randomBill.toString());
      alert("Đã nhận diện mã QR khách hàng!");
    }, 1500);
  };

  const handleTabChange = (newTab: typeof tab) => {
    setTab(newTab);
    if (typeof window !== "undefined") {
      localStorage.setItem("staff_active_tab", newTab);
    }
  };
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const storedTab = localStorage.getItem("staff_active_tab");
      if (storedTab) {
        setTab(storedTab as any);
      }
    }
  }, []);
  const [staffId, setStaffId] = useState("");
  const [isRegGateLocked, setIsRegGateLocked] = useState(false);
  const [availList, setAvailList] = useState<any[]>([]);
  const [weekOffset, setWeekOffset] = useState(0);
  const [latePenaltyStartMinutes, setLatePenaltyStartMinutes] = useState("10");
  const [latePenaltyBaseAmount, setLatePenaltyBaseAmount] = useState("50000");
  const [latePenaltyIntervalMinutes, setLatePenaltyIntervalMinutes] = useState("10");
  const [latePenaltyMultiplier, setLatePenaltyMultiplier] = useState("2");
  const [latePenaltyMaxAmount, setLatePenaltyMaxAmount] = useState("500000");
  const [adjustmentsList, setAdjustmentsList] = useState<any[]>([]);
  const [detailedHolidaysList, setDetailedHolidaysList] = useState<any[]>([]);
  const [payrollFromDate, setPayrollFromDate] = useState(() => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}-01`;
  });
  const [payrollToDate, setPayrollToDate] = useState(() => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const lastDay = new Date(year, d.getMonth() + 1, 0).getDate();
    return `${year}-${month}-${String(lastDay).padStart(2, '0')}`;
  });
  const [payrollDetailTab, setPayrollDetailTab] = useState<"adjustments" | "shifts">("adjustments");
  const [backendStaffPayroll, setBackendStaffPayroll] = useState<any>(null);

  const setPayrollThisMonth = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const lastDay = new Date(year, d.getMonth() + 1, 0).getDate();
    setPayrollFromDate(`${year}-${month}-01`);
    setPayrollToDate(`${year}-${month}-${String(lastDay).padStart(2, '0')}`);
  };

  const setPayrollLastMonth = () => {
    const now = new Date();
    const firstOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastOfPrevMonth = new Date(firstOfThisMonth.getTime() - 1);
    const prevYear = lastOfPrevMonth.getFullYear();
    const prevMonth = String(lastOfPrevMonth.getMonth() + 1).padStart(2, '0');
    const prevLastDay = String(lastOfPrevMonth.getDate()).padStart(2, '0');
    setPayrollFromDate(`${prevYear}-${prevMonth}-01`);
    setPayrollToDate(`${prevYear}-${prevMonth}-${prevLastDay}`);
  };

  const setPayrollAllTime = () => {
    setPayrollFromDate("");
    setPayrollToDate("");
  };

  const fetchStaffPayroll = async () => {
    if (!activeStaff) return;
    try {
      const locId = activeLocation?.id || "govap-branch";
      const fromParam = payrollFromDate || "2000-01-01";
      const toParam = payrollToDate || "2099-12-31";
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/payroll?locationId=${locId}&fromDate=${fromParam}&toDate=${toParam}`);
      if (res.ok) {
        const data = await res.json();
        const myP = data.find((p: any) => p.userId === activeStaff.id || (activeStaff.phone && p.phoneNumber === activeStaff.phone));
        if (myP) {
          setBackendStaffPayroll(myP);
        } else {
          setBackendStaffPayroll(null);
        }
      }
    } catch (err) {
      console.error(err);
    }
  };
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<"success" | "warning" | "info">("success");

  const showToast = (msg: string, type: "success" | "warning" | "info" = "success") => {
    setToastMessage(msg);
    setToastType(type);
    setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  };
  const [officialSchedulesList, setOfficialSchedulesList] = useState<any[]>([]);
  const [schedSubTab, setSchedSubTab] = useState<"official" | "free">("official");
  const [selectedTodayShiftId, setSelectedTodayShiftId] = useState<string | null>(null);
  const [showRegModal, setShowRegModal] = useState(false);
  const [selectedStartHour, setSelectedStartHour] = useState("07:00");
  const [selectedEndHour, setSelectedEndHour] = useState("12:00");
  const [isOvernightReg, setIsOvernightReg] = useState(false);
  const [securityAllowancePerHour, setSecurityAllowancePerHour] = useState("2000");
  const [nightAllowancePerHour, setNightAllowancePerHour] = useState("5000");
  const [staffWagePeriodsList, setStaffWagePeriodsList] = useState<any[]>([]);

  const getStaffHourlyWageForDateClient = (userId: string, dateStr: string, defaultWage: number = 25000) => {
    if (!staffWagePeriodsList || staffWagePeriodsList.length === 0 || !userId) return defaultWage;
    const userPeriods = staffWagePeriodsList.filter((p: any) => p.employeeId === userId);
    if (userPeriods.length === 0) return defaultWage;

    const matched = userPeriods.filter((p: any) => {
      if (!p.fromDate) return false;
      if (dateStr < p.fromDate) return false;
      if (p.toDate && dateStr > p.toDate) return false;
      return true;
    });
    if (matched.length === 0) return defaultWage;

    matched.sort((a: any, b: any) => (b.fromDate || "").localeCompare(a.fromDate || ""));
    return matched[0].hourlyWage || defaultWage;
  };

  // Scanner
  const [scanning, setScanning] = useState(true);
  const [scanPhone, setScanPhone] = useState("");
  const [billAmt, setBillAmt] = useState("");
  const [scanResult, setScanResult] = useState<any>(null);

  // Attendance
  const [gpsDist, setGpsDist] = useState(30);
  const [isNearCounter, setIsNearCounter] = useState(true);
  const [gpsDenied, setGpsDenied] = useState(false);
  const [isRequestingGps, setIsRequestingGps] = useState(false);
  const [showGpsHelpModal, setShowGpsHelpModal] = useState(false);

  // Schedule
  const [shiftDate, setShiftDate] = useState("");
  const [shiftType, setShiftType] = useState("Sáng (07:00 - 12:00)");
  const [expandReg, setExpandReg] = useState(false);
  const [expandShifts, setExpandShifts] = useState(true);
  const [selectedDate, setSelectedDate] = useState("2026-06-02");


  // Requests
  const [reqType, setReqType] = useState<"leave" | "swap" | "extension">("leave");
  const [extensionDurationMinutes, setExtensionDurationMinutes] = useState("");
  const [reqDate, setReqDate] = useState("");
  const [reqDetails, setReqDetails] = useState("");
  const [swapShiftId, setSwapShiftId] = useState("");
  const [swapStaffName, setSwapStaffName] = useState("");
  const [targetShiftId, setTargetShiftId] = useState("");
  const [colleagues, setColleagues] = useState<any[]>([]);
  const [ownShiftsCollapsed, setOwnShiftsCollapsed] = useState(false);
  const [colleagueShiftsCollapsed, setColleagueShiftsCollapsed] = useState(false);
  const [swapWithStaffId, setSwapWithStaffId] = useState("");
  const [swapWithShiftId, setSwapWithShiftId] = useState("");
  const [swapColleagueDate, setSwapColleagueDate] = useState("");
  const [showNotifications, setShowNotifications] = useState(false);
  const [pushPermission, setPushPermission] = useState<string>("");
  const [pushDebugInfo, setPushDebugInfo] = useState<any>(null);
  const [pushTestResult, setPushTestResult] = useState<any>(null);
  const [loadingPushDebug, setLoadingPushDebug] = useState(false);

  React.useEffect(() => {
    if (showPushNotificationPrompt) {
      setShowNotifications(true);
      setShowPushNotificationPrompt(false);
    }
  }, [showPushNotificationPrompt]);

  React.useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setPushPermission(Notification.permission);
    }
  }, [showNotifications]);

  const handleNotificationClick = (n: any) => {
    if (!n.isRead) markNotificationAsRead?.(n.id);
    setShowNotifications(false);
    const titleLower = (n.title || "").toLowerCase();
    const msgLower = (n.message || "").toLowerCase();
    if (n.link === "requests" || titleLower.includes("ca") || titleLower.includes("đơn") || titleLower.includes("nghỉ") || titleLower.includes("yêu cầu") || msgLower.includes("đổi ca") || msgLower.includes("kéo ca") || msgLower.includes("nghỉ phép")) {
      setTab("requests");
    } else if (n.link === "schedule" || titleLower.includes("lịch") || msgLower.includes("lịch")) {
      setTab("schedule");
    } else if (n.link === "attend" || titleLower.includes("chấm công") || titleLower.includes("giờ làm") || msgLower.includes("tăng ca")) {
      setTab("attend");
    }
  };

  const parseTimeToFloat = (timeStr: string) => {
    if (!timeStr) return 0;
    const parts = timeStr.split(":");
    return parseFloat(parts[0]) + (parts[1] ? parseFloat(parts[1]) / 60 : 0);
  };

  React.useEffect(() => {
    const startVal = parseTimeToFloat(selectedStartHour);
    const endVal = parseTimeToFloat(selectedEndHour);
    if (endVal < startVal) {
      setIsOvernightReg(true);
    } else {
      setIsOvernightReg(false);
    }
  }, [selectedStartHour, selectedEndHour]);

  const locked = activeBrand?.status === "suspended" || activeLocation?.status === "suspended";

  const fetchHrmConfigs = async () => {
    try {
      const locId = activeStaff?.locationId || activeLocation?.id || "govap-branch";
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${locId}`);
      if (res.ok) {
        const data = await res.json();
        const lockVal = data.find((c: any) => c.configKey === "ShiftRegistrationLocked")?.configValue;
        setIsRegGateLocked(lockVal === "true");

        const noteVal = data.find((c: any) => c.configKey === "ManagerNote")?.configValue;
        if (noteVal) setManagerNote(noteVal);

        const startVal = data.find((c: any) => c.configKey === "LatePenaltyStartMinutes")?.configValue;
        if (startVal) setLatePenaltyStartMinutes(startVal);
        const baseVal = data.find((c: any) => c.configKey === "LatePenaltyBaseAmount")?.configValue;
        if (baseVal) setLatePenaltyBaseAmount(baseVal);
        const intervalVal = data.find((c: any) => c.configKey === "LatePenaltyIntervalMinutes")?.configValue;
        if (intervalVal) setLatePenaltyIntervalMinutes(intervalVal);
        const multVal = data.find((c: any) => c.configKey === "LatePenaltyMultiplier")?.configValue;
        if (multVal) setLatePenaltyMultiplier(multVal);
        const maxAmtVal = data.find((c: any) => c.configKey === "LatePenaltyMaxAmount")?.configValue;
        if (maxAmtVal) setLatePenaltyMaxAmount(maxAmtVal);
        const secVal = data.find((c: any) => c.configKey === "SecurityAllowancePerHour")?.configValue;
        if (secVal) setSecurityAllowancePerHour(secVal);
        const nightVal = data.find((c: any) => c.configKey === "NightAllowancePerHour")?.configValue;
        if (nightVal) setNightAllowancePerHour(nightVal);

        const adjVal = data.find((c: any) => c.configKey === "Adjustments")?.configValue;
        if (adjVal) {
          try {
            setAdjustmentsList(JSON.parse(adjVal));
          } catch {
            setAdjustmentsList([]);
          }
        } else {
          setAdjustmentsList([]);
        }

        const holDetVal = data.find((c: any) => c.configKey === "Holidays_Detailed")?.configValue;
        if (holDetVal) {
          try {
            setDetailedHolidaysList(JSON.parse(holDetVal));
          } catch {
            setDetailedHolidaysList([]);
          }
        } else {
          setDetailedHolidaysList([]);
        }

        const wagePeriodsVal = data.find((c: any) => c.configKey === "StaffWagePeriods")?.configValue;
        if (wagePeriodsVal) {
          try {
            setStaffWagePeriodsList(JSON.parse(wagePeriodsVal));
          } catch {
            setStaffWagePeriodsList([]);
          }
        } else {
          setStaffWagePeriodsList([]);
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchAvails = async () => {
    try {
      const locId = activeStaff?.locationId || activeLocation?.id || "govap-branch";
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/availability?locationId=${locId}`);
      if (res.ok) {
        const data = await res.json();
        setAvailList(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchOfficialSchedules = async () => {
    try {
      const locId = activeStaff?.locationId || activeLocation?.id || "govap-branch";
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/schedules?locationId=${locId}`);
      if (res.ok) {
        const data = await res.json();
        setOfficialSchedulesList(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchColleagues = async () => {
    try {
      // Staff-per-Branch: chỉ lấy đồng nghiệp cùng Branch qua API
      const locId = activeStaff?.locationId || activeLocation?.id || "govap-branch";
      const res = await fetch(`${getApiBaseUrl()}/api/auth/staff?locationId=${locId}`);
      if (res.ok) {
        const data = await res.json();
        const filtered = data.filter((u: any) =>
          u.id !== activeStaff?.id &&
          u.roleId !== 1 && u.roleId !== 2
        );
        setColleagues(filtered);
      }
    } catch (err) {
      console.error(err);
    }
  };

  React.useEffect(() => {
    if (activeStaff) {
      fetchHrmConfigs();
      fetchAvails();
      fetchOfficialSchedules();
      fetchColleagues();
      fetchStaffPayroll();
      if (!reqDate) {
        const todayStr = new Date().toISOString().split('T')[0];
        setReqDate(todayStr);
        setSwapColleagueDate(todayStr);
      }
      if (!swapColleagueDate) {
        setSwapColleagueDate(new Date().toISOString().split('T')[0]);
      }
    }
  }, [activeStaff, tab, activeLocation?.id, reqDate, swapColleagueDate, payrollFromDate, payrollToDate]);

  React.useEffect(() => {
    if (typeof window !== "undefined" && navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'geolocation' as PermissionName }).then(status => {
        if (status.state === 'denied') {
          setGpsDenied(true);
        } else if (status.state === 'granted') {
          setGpsDenied(false);
        }
        status.onchange = () => {
          if (status.state === 'denied') {
            setGpsDenied(true);
          } else if (status.state === 'granted') {
            setGpsDenied(false);
          }
        };
      }).catch(() => {});
    }
  }, []);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffId) return;
    const ok = loginStaff?.(staffId);
    if (!ok) alert("Mã ID nhân sự không hợp lệ!");
  };

  const handleScan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanPhone || !billAmt) return;
    const customer = customers.find((c: any) => c.phone === scanPhone.trim());
    if (!customer) { alert("Không tìm thấy thành viên có số điện thoại trên hệ thống!"); return; }
    const result = addPointsToCustomer(scanPhone.trim(), parseInt(billAmt), activeStaff?.name || "NV");
    setScanResult(result);
    setTimeout(() => { setScanResult(null); setScanPhone(""); setBillAmt(""); setScanning(true); }, 3000);
  };

  const triggerRequestGps = (autoClockIn: boolean = false) => {
    if (!navigator.geolocation) {
      showToast("Trình duyệt của bạn không hỗ trợ định vị GPS!", "warning");
      return;
    }

    setIsRequestingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        setIsRequestingGps(false);
        setGpsDenied(false);
        setShowGpsHelpModal(false);
        showToast("Đã cấp quyền GPS thành công!", "success");

        if (autoClockIn) {
          const { latitude, longitude } = position.coords;
          const result = await clockInStaff(latitude, longitude);
          if (result.success && result.lateMinutes > 0) {
            showToast(`Chấm công thành công. Trễ ca ${result.lateMinutes} phút!`, "warning");
          } else if (result.success) {
            showToast("Chấm công vào ca thành công!", "success");
          } else {
            showToast("Chấm công thất bại: " + (result.message || ""), "warning");
          }
          await fetchOfficialSchedules();
        }
      },
      (error) => {
        setIsRequestingGps(false);
        setGpsDenied(true);
        console.error("GPS Error:", error);
        if (error.code === 1) {
          showToast("Thiết bị đang chặn quyền GPS. Vui lòng mở quyền theo hướng dẫn!", "warning");
          setShowGpsHelpModal(true);
        } else {
          navigator.geolocation.getCurrentPosition(
            async (pos) => {
              setGpsDenied(false);
              setShowGpsHelpModal(false);
              showToast("Đã định vị thành công!", "success");
              if (autoClockIn) {
                const { latitude, longitude } = pos.coords;
                const result = await clockInStaff(latitude, longitude);
                if (result.success && result.lateMinutes > 0) {
                  showToast(`Chấm công thành công. Trễ ca ${result.lateMinutes} phút!`, "warning");
                } else if (result.success) {
                  showToast("Chấm công vào ca thành công!", "success");
                } else {
                  showToast("Chấm công thất bại: " + (result.message || ""), "warning");
                }
                await fetchOfficialSchedules();
              }
            },
            (fallbackErr) => {
              console.error("Fallback GPS error:", fallbackErr);
              showToast("Không thể lấy định vị GPS. Vui lòng kiểm tra cài đặt vị trí!", "warning");
              setShowGpsHelpModal(true);
            },
            { enableHighAccuracy: false, timeout: 10000 }
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleClockIn = () => {
    if (!navigator.geolocation) {
      showToast("Trình duyệt của bạn không hỗ trợ định vị GPS!", "warning");
      return;
    }

    setIsRequestingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        setIsRequestingGps(false);
        setGpsDenied(false);
        const { latitude, longitude } = position.coords;
        const result = await clockInStaff(latitude, longitude);
        if (result.success && result.lateMinutes > 0) {
          showToast(`Chấm công thành công. Trễ ca ${result.lateMinutes} phút!`, "warning");
        } else if (result.success) {
          showToast("Chấm công vào ca thành công!", "success");
        } else {
          showToast("Chấm công thất bại: " + (result.message || ""), "warning");
        }
        await fetchOfficialSchedules();
      },
      (error) => {
        setIsRequestingGps(false);
        setGpsDenied(true);
        console.error("Clock-in GPS Error:", error);
        if (error.code === 1) {
          showToast("Trình duyệt từ chối GPS. Bấm 'Kích hoạt lại yêu cầu GPS' bên dưới!", "warning");
          setShowGpsHelpModal(true);
        } else {
          navigator.geolocation.getCurrentPosition(
            async (pos) => {
              setGpsDenied(false);
              const { latitude, longitude } = pos.coords;
              const result = await clockInStaff(latitude, longitude);
              if (result.success && result.lateMinutes > 0) {
                showToast(`Chấm công thành công. Trễ ca ${result.lateMinutes} phút!`, "warning");
              } else if (result.success) {
                showToast("Chấm công vào ca thành công!", "success");
              } else {
                showToast("Chấm công thất bại: " + (result.message || ""), "warning");
              }
              await fetchOfficialSchedules();
            },
            (fallbackErr) => {
              console.error("Fallback error:", fallbackErr);
              showToast("Không thể lấy định vị GPS. Vui lòng cấp quyền truy cập vị trí trên thiết bị!", "warning");
            },
            { enableHighAccuracy: false, timeout: 10000 }
          );
        }
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const handleClockOut = async () => {
    if (confirm("Xác nhận ra ca? Lưu ý: Nếu Checkout sớm trước giờ ca kết thúc, hệ thống sẽ ghi nhận cảnh báo sớm gửi về quản lý!")) {
      await clockOutStaff();
      showToast("Chấm công ra ca thành công!", "success");
      await fetchOfficialSchedules();
    }
  };

  const handleRegShift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!shiftDate) return;
    if (isRegGateLocked) {
      alert("Cổng đăng ký ca rảnh hiện đang khóa!");
      return;
    }
    registerShift?.(shiftDate, shiftType, activeLocation?.id || "govap-branch");
    setShiftDate("");
  };

  const handleReq = (e: React.FormEvent) => {
    e.preventDefault();
    if (reqType === "leave") {
      if (!targetShiftId) {
        alert("Vui lòng chọn ca trực muốn xin nghỉ!");
        return;
      }
      if (!reqDate) return;
    }

    let detailsText = reqDetails;
    if (reqType === "swap") {
      if (!reqDate) {
        alert("Vui lòng chọn ngày muốn đổi ca!");
        return;
      }
      if (!targetShiftId || !swapWithStaffId || !swapWithShiftId) {
        alert("Vui lòng chọn đầy đủ ca của bạn, đồng nghiệp và ca của đồng nghiệp!");
        return;
      }
      if (!reqDetails) {
        alert("Vui lòng nhập lý do đổi ca!");
        return;
      }
      const mySelectedShift = (officialSchedulesList || []).find((s: any) => s.id === targetShiftId);
      const colleagueSelectedShift = (officialSchedulesList || []).find((s: any) => s.id === swapWithShiftId);
      const myTimeRange = mySelectedShift ? `${mySelectedShift.startTime} - ${mySelectedShift.endTime}` : "";
      const colleagueTimeRange = colleagueSelectedShift ? `${colleagueSelectedShift.startTime} - ${colleagueSelectedShift.endTime}` : "";
      detailsText = `Đổi ca (${myTimeRange}) ngày ${reqDate} với đồng nghiệp ${swapStaffName} (ca ${colleagueTimeRange}). Lý do: ${reqDetails}`;
    } else if (reqType === "extension") {
      if (!reqDate) {
        alert("Vui lòng chọn ngày muốn kéo ca!");
        return;
      }
      if (!targetShiftId || !swapWithStaffId || !swapWithShiftId || !extensionDurationMinutes) {
        alert("Vui lòng chọn đầy đủ ca của bạn, đồng nghiệp, ca của đồng nghiệp và số phút kéo ca!");
        return;
      }
      if (!reqDetails) {
        alert("Vui lòng nhập lý do kéo ca!");
        return;
      }
      const mySelectedShift = (officialSchedulesList || []).find((s: any) => s.id === targetShiftId);
      const colleagueSelectedShift = (officialSchedulesList || []).find((s: any) => s.id === swapWithShiftId);
      const myTimeRange = mySelectedShift ? `${mySelectedShift.startTime} - ${mySelectedShift.endTime}` : "";
      const colleagueTimeRange = colleagueSelectedShift ? `${colleagueSelectedShift.startTime} - ${colleagueSelectedShift.endTime}` : "";
      detailsText = `Kéo ca thêm ${extensionDurationMinutes} phút với đồng nghiệp ${swapStaffName} (ca bạn: ${myTimeRange}, ca đồng nghiệp: ${colleagueTimeRange}). Lý do: ${reqDetails}`;
    } else {
      if (!reqDetails) {
        alert("Vui lòng nhập lý do xin vắng mặt!");
        return;
      }
      const mySelectedShift = (officialSchedulesList || []).find((s: any) => s.id === targetShiftId);
      if (mySelectedShift) {
        detailsText = `Xin vắng mặt ca ${mySelectedShift.startTime} - ${mySelectedShift.endTime} ngày ${mySelectedShift.date}. Lý do: ${reqDetails}`;
      }
    }

    submitRequest?.(
      reqType,
      detailsText,
      reqDate,
      targetShiftId || undefined,
      (reqType === "swap" || reqType === "extension") ? swapStaffName : undefined,
      (reqType === "swap" || reqType === "extension") ? swapWithStaffId : undefined,
      (reqType === "swap" || reqType === "extension") ? swapWithShiftId : undefined,
      reqType === "extension" ? parseInt(extensionDurationMinutes) : undefined
    );
    alert("Yêu cầu đã được gửi lên hệ thống thành công!");
    setReqDate("");
    setReqDetails("");
    setExtensionDurationMinutes("");
    setSwapShiftId("");
    setSwapStaffName("");
    setTargetShiftId("");
    setSwapWithStaffId("");
    setSwapWithShiftId("");
  };

  // === LOCK ===
  const LockView = () => (
    <div className="flex flex-col items-center justify-center h-full px-6 text-center space-y-6 anim-fadeUp py-20">
      <div className="w-16 h-16 rounded-3xl bg-[#FADCD5] border border-[#7c4831]/15 flex items-center justify-center text-[#7A2F1E] shadow-sm animate-bounce">
        <Lock size={28} />
      </div>
      <div className="space-y-2">
        <h2 className="text-lg font-black text-[#7A2F1E] uppercase">Hệ Thống Tạm Khóa</h2>
        <p className="text-xs text-[#7c4831] font-semibold max-w-xs leading-relaxed">
          Tài khoản chi nhánh F&B này đã bị tạm khóa do quá hạn thanh toán hóa đơn cước SaaS hoặc vi phạm chính sách bảo mật hệ thống. Vui lòng liên hệ Super Admin.
        </p>
      </div>
      <Link href="/" className="btn btn-ghost py-2.5 px-5 text-xs flex items-center gap-1.5"><ArrowLeft size={12} /> Quay lại trang chủ</Link>
    </div>
  );

  // === AUTH ===
  const AuthView = () => (
    <div className="flex flex-col justify-center h-full px-5 py-8 min-h-[500px]">
      <div className="text-center space-y-2 mb-6">
        <div className="w-12 h-12 rounded-2xl bg-[#7c4831] flex items-center justify-center mx-auto shadow-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png?v=7" alt="Logo" className="w-8 h-8 object-contain" />
        </div>
        <h2 className="text-base font-black text-[#7c4831] uppercase tracking-wide">Cổng Nhân Viên</h2>
        <p className="text-[10px] text-[#4B3621]/60 font-bold uppercase tracking-widest font-mono">Staff Authentication Portal</p>
      </div>
      <form onSubmit={handleLogin} className="space-y-4">
        <div className="space-y-1.5">
          <label className="text-[10px] font-bold text-[#7c4831] uppercase tracking-wider block">Mã số ID nhân sự *</label>
          <input
            type="text"
            placeholder="Ví dụ: s-1, s-2, s-3"
            required
            value={staffId}
            onChange={e => setStaffId(e.target.value)}
            className="input w-full text-sm font-semibold"
            id="staff-id"
          />
        </div>
        <button type="submit" className="btn btn-primary w-full py-3 text-sm font-bold" id="staff-login">
          Xác thực nhân viên
        </button>
        <div className="text-center">
          <Link href="/" className="text-[9px] font-bold text-[#7c4831]/60 hover:text-[#7c4831] transition-all uppercase tracking-wider">
            Quay lại Cổng Đăng Nhập
          </Link>
        </div>
      </form>
    </div>
  );

  // === SCAN ===
  const ScanView = () => (
    <div className="space-y-4 pb-28 anim-fadeUp">
      <div className="card">
        <h3 className="text-base font-bold text-[#7c4831] uppercase">Tích Điểm Cho Khách</h3>
        <p className="text-xs text-[#4B3621]/70 font-semibold mt-1">Cộng điểm hóa đơn thanh toán cho thực khách tại quầy</p>
      </div>

      {scanResult ? (
        <div className="card text-center bg-[#D3ECE1] border border-[#7c4831]/10 shadow-sm anim-scaleIn py-8">
          <CheckCircle size={40} className="text-[#1B523A] mx-auto mb-3" />
          <h4 className="text-base font-bold text-[#1B523A] uppercase">Thao Tác Thành Công!</h4>
          <p className="text-xs font-mono font-bold text-[#1B523A] mt-2">+{scanResult.pointsAdded} điểm đã nạp vào tài khoản khách</p>
        </div>
      ) : (
        <form onSubmit={handleScan} className="card space-y-4 anim-fadeUp">
          <div
            onClick={triggerMockScan}
            className="w-full h-28 rounded-2xl bg-[#FAF9F6] hover:bg-[#FAF9F6]/80 flex flex-col items-center justify-center border border-[#7c4831]/10 cursor-pointer transition-colors relative overflow-hidden"
          >
            {isScanningSimulated ? (
              <div className="absolute inset-0 bg-[#7c4831]/5 flex flex-col items-center justify-center space-y-2">
                <div className="w-10 h-10 border-2 border-[#7c4831] border-t-transparent rounded-full animate-spin" />
                <span className="text-[10px] font-bold text-[#7c4831] animate-pulse uppercase">Đang mở camera quét...</span>
              </div>
            ) : (
              <>
                <ScanLine size={32} className="text-[#7c4831] animate-pulse" />
                <span className="text-[9px] font-bold text-[#7c4831]/60 uppercase tracking-wider mt-2">Bấm để quét mã QR thẻ thành viên</span>
              </>
            )}
          </div>
          <div className="space-y-3">
            <input
              type="tel"
              placeholder="Số điện thoại khách hàng *"
              required
              value={scanPhone}
              onChange={e => setScanPhone(e.target.value)}
              className="input w-full text-sm font-semibold"
              id="scan-phone"
            />
            <input
              type="number"
              placeholder="Số tiền trên hóa đơn (VNĐ) *"
              required
              value={billAmt}
              onChange={e => setBillAmt(e.target.value)}
              className="input w-full text-sm font-semibold"
              id="scan-bill"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button type="button" onClick={() => { setScanPhone(""); setBillAmt(""); }} className="btn btn-ghost py-2 text-xs">Xóa nhập liệu</button>
            <button type="submit" className="btn btn-primary py-2 text-xs" id="scan-confirm">Xác Nhận</button>
          </div>
        </form>
      )}
    </div>
  );

  // === ATTEND ===
  const AttendView = () => {
    const todayStr = new Date().toLocaleDateString("vi-VN", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const todayDateStr = `${yyyy}-${mm}-${dd}`;

    const nowMs = now.getTime();
    const formatDateLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const yesterdayDateStr = formatDateLocal(new Date(nowMs - 86400000));
    const tomorrowDateStr = formatDateLocal(new Date(nowMs + 86400000));
    const getShiftBoundsMs = (shObj: any) => {
      const [sh, sm] = (shObj.startTime || "00:00").split(":").map(Number);
      const [eh, em] = (shObj.endTime || "00:00").split(":").map(Number);
      const base = new Date(`${shObj.date}T00:00:00`).getTime();
      const startMs = base + (sh * 60 + sm) * 60000;
      let endMs = base + (eh * 60 + em) * 60000;
      if (endMs <= startMs) endMs += 86400000;
      return { startMs, endMs };
    };
    const shiftsToday = (officialSchedulesList || []).filter((s: any) => {
      if (!isMyShift(s)) return false;
      if (s.date === todayDateStr) return true;
      const { startMs, endMs } = getShiftBoundsMs(s);
      if (s.date === tomorrowDateStr && nowMs >= startMs - 120 * 60000 && nowMs <= endMs) return true;
      if (s.date === yesterdayDateStr && nowMs <= endMs && !s.clockedOut) return true;
      return false;
    });

    const currentHourFloat = now.getHours() + now.getMinutes() / 60;

    // Sắp xếp các ca theo thời gian bắt đầu thực tế
    const sortedShiftsToday = [...shiftsToday].sort(
      (a: any, b: any) => getShiftBoundsMs(a).startMs - getShiftBoundsMs(b).startMs
    );

    // Xác định ca trực mục tiêu (Current Target Shift)
    const currentShift = (() => {
      if (selectedTodayShiftId) {
        const manual = sortedShiftsToday.find(s => s.id === selectedTodayShiftId);
        if (manual) return manual;
      }
      // Ưu tiên ca đang trong khung giờ trực [start - 30m, end]
      const inWindow = sortedShiftsToday.find(s => {
        const { startMs, endMs } = getShiftBoundsMs(s);
        return nowMs >= (startMs - 30 * 60000) && nowMs <= endMs;
      });
      if (inWindow) return inWindow;

      // Ưu tiên ca kế tiếp hôm nay chưa hoàn thành
      const nextUnfinished = sortedShiftsToday.find(s => !s.clockedOut);
      if (nextUnfinished) return nextUnfinished;

      return sortedShiftsToday[0];
    })();

    const activeShiftNow = currentShift;
    const currentBounds = currentShift ? getShiftBoundsMs(currentShift) : null;

    const isShiftWindowOpen = currentShift && currentBounds ? nowMs >= (currentBounds.startMs - 30 * 60000) : false;
    const isShiftWindowClosed = currentShift && currentBounds ? nowMs > currentBounds.endMs : false;

    const isThisShiftClockedIn = !!(currentShift?.clockedIn || currentShift?.checkInTime);
    const isThisShiftClockedOut = !!(currentShift?.clockedOut || currentShift?.checkOutTime);

    const hasShiftToday = shiftsToday.length > 0;
    const isShiftTimeNow = isShiftWindowOpen && !isShiftWindowClosed;

    const displayCheckIn = currentShift?.checkInTime
      ? currentShift.checkInTime.slice(0, 5)
      : (isThisShiftClockedIn ? (timekeeping.clockInTime || currentShift.startTime) : "--:--");

    const displayCheckOut = currentShift?.checkOutTime
      ? currentShift.checkOutTime.slice(0, 5)
      : (isThisShiftClockedOut ? (timekeeping.clockOutTime || currentShift.endTime) : "--:--");

    return (
      <div className="space-y-4 pb-28 anim-fadeUp">
        <div className="card space-y-6">
          {/* Header */}
          <div className="border-b border-[#7c4831]/10 pb-3.5">
            <h3 className="text-base font-extrabold text-[#7c4831] uppercase tracking-wide">Điểm danh ca trực</h3>
            <p className="text-xs text-[#4B3621]/60 font-medium">Xác thực giờ làm việc qua định vị GPS chi nhánh</p>
          </div>

          {/* Simple Employee Profile Row */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FAF9F6] border border-[#7c4831]/10 flex items-center justify-center text-[#7c4831] font-black text-sm shadow-sm shrink-0">
              {activeStaff?.name ? activeStaff.name.charAt(0) : "NV"}
            </div>
            <div>
              <h4 className="text-xs font-extrabold text-[#7c4831] uppercase tracking-wide">{activeStaff?.name || "Nhân viên"}</h4>
              <p className="text-[10px] text-[#4B3621]/60 font-semibold mt-0.5">Pha Chế · ID: {activeStaff?.id || "s-1"}</p>
            </div>
          </div>

          {/* Minimal Live Clock */}
          <div className="flex flex-col items-center justify-center py-4 bg-[#FAF9F6] border border-[#7c4831]/10 rounded-2xl">
            <LiveClock />
            <span className="text-[9px] font-bold text-[#7c4831]/50 uppercase tracking-wider mt-1.5">{todayStr}</span>
          </div>

          {/* Real GPS Info Badge */}
          <div className="p-3.5 rounded-xl border bg-amber-50 border-amber-200/40 text-[#7c4831] flex items-center gap-2 text-[11px] font-bold">
            <MapPin size={13} className="animate-pulse" />
            <span>Yêu cầu định vị GPS thực tế khi chấm công</span>
          </div>

          {/* Multi-shift selector if employee has >= 2 shifts today */}
          {sortedShiftsToday.length > 1 && (
            <div className="space-y-2 p-3 bg-stone-50/80 border border-[#7c4831]/15 rounded-2xl">
              <div className="flex items-center justify-between">
                <span className="text-[9.5px] font-black uppercase text-[#7c4831] tracking-wider flex items-center gap-1.5">
                  <span>📅</span> Bạn có {sortedShiftsToday.length} ca trực hôm nay:
                </span>
                <span className="text-[8.5px] text-gray-500 font-semibold">Chọn ca cần xem/chấm</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {sortedShiftsToday.map((sh: any, idx: number) => {
                  const isSel = currentShift?.id === sh.id;
                  const isDone = !!(sh.clockedOut || sh.checkOutTime);
                  const isInProg = !!(sh.clockedIn || sh.checkInTime) && !isDone;

                  return (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => setSelectedTodayShiftId(sh.id)}
                      className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                        isSel
                          ? "border-[#7c4831] bg-white shadow-xs ring-2 ring-[#7c4831]/20"
                          : "border-gray-200 bg-white/70 hover:bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-extrabold uppercase flex-wrap gap-1">
                        <span className={isSel ? "text-[#7c4831]" : "text-gray-700"}>
                          Ca {idx + 1}: {sh.startTime} – {sh.endTime}
                        </span>
                        {sh.isSecurity && (
                          <span className="text-[7.5px] font-black uppercase text-blue-900 bg-blue-100 px-1.5 py-0.5 rounded border border-blue-200">
                            🛡️ Bảo vệ
                          </span>
                        )}
                        {sh.isNightShift && (
                          <span className="text-[7.5px] font-black uppercase text-purple-900 bg-purple-100 px-1.5 py-0.5 rounded border border-purple-200">
                            🌙 Ca khuya
                          </span>
                        )}
                      </div>
                      <div className="mt-1">
                        {isDone ? (
                          <span className="text-[7.5px] font-black uppercase text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 inline-block">
                            ✓ Đã hoàn thành
                          </span>
                        ) : isInProg ? (
                          <span className="text-[7.5px] font-black uppercase text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 inline-block">
                            🟢 Đang trực
                          </span>
                        ) : (
                          <span className="text-[7.5px] font-bold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded inline-block">
                            ⚪ Chưa vào ca
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Minimal Time Logs */}
          <div className="space-y-1.5">
            {currentShift && (
              <div className="flex justify-between items-center text-[10px] font-bold text-[#7c4831] px-1">
                <span>Chi tiết ca: {currentShift.startTime} – {currentShift.endTime}</span>
                {sortedShiftsToday.length > 1 && (
                  <span className="text-[8.5px] font-extrabold text-gray-400">
                    Ca {sortedShiftsToday.findIndex((s: any) => s.id === currentShift.id) + 1}/{sortedShiftsToday.length}
                  </span>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div className="p-3 bg-[#FAF9F6] border border-[#7c4831]/10 rounded-xl space-y-1 text-center">
                <span className="text-[9px] font-bold text-[#7c4831]/60 uppercase tracking-wider">Giờ vào</span>
                <p className="text-sm font-mono font-black text-[#7c4831]">{displayCheckIn}</p>
              </div>
              <div className="p-3 bg-[#FAF9F6] border border-[#7c4831]/10 rounded-xl space-y-1 text-center">
                <span className="text-[9px] font-bold text-[#7c4831]/60 uppercase tracking-wider">Giờ ra</span>
                <p className="text-sm font-mono font-black text-[#7c4831]">{displayCheckOut}</p>
              </div>
            </div>
          </div>

          {timekeeping.lateMinutes > 0 && (
            <div className="p-3 rounded-xl bg-[#FEF3C7] text-[10px] text-[#92400E] flex items-center gap-1.5 font-bold border border-[#92400E]/10">
              <AlertTriangle size={12} /> Ghi nhận đi trễ {timekeeping.lateMinutes} phút
            </div>
          )}

          {/* Unified Primary Action Button */}
          <div className="pt-1 space-y-2.5">
            {!hasShiftToday ? (
              <div className="p-4 bg-amber-50 text-[#7c4831] border border-amber-200/50 rounded-2xl text-center text-xs font-bold space-y-1">
                <AlertTriangle size={20} className="mx-auto text-amber-600 mb-1" />
                <p>Hôm nay bạn không có ca trực nào được xếp.</p>
                <p className="text-[10px] text-gray-500 font-semibold">Chức năng chấm công chỉ mở khi bạn có lịch trực chính thức hôm nay.</p>
              </div>
            ) : isThisShiftClockedOut ? (
              <div className="space-y-2">
                <button
                  disabled
                  className="btn w-full py-3.5 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm transition-all bg-blue-100 text-blue-800 border border-blue-200 cursor-not-allowed"
                >
                  <CheckCircle size={14} /> ĐÃ HOÀN THÀNH CA ({currentShift.startTime} – {currentShift.endTime})
                </button>

                {/* Tự động gợi ý chuyển sang ca tiếp theo nếu hôm nay còn ca */}
                {(() => {
                  const nextShift = sortedShiftsToday.find(s => s.id !== currentShift.id && !s.clockedOut);
                  if (nextShift) {
                    return (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-[11px] font-bold text-[#7c4831] flex items-center justify-between gap-2 shadow-2xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-base">👉</span>
                          <div className="min-w-0">
                            <p className="font-extrabold uppercase truncate">Ca kế tiếp: {nextShift.startTime} – {nextShift.endTime}</p>
                            <p className="text-[9.5px] text-gray-500 font-medium">Hệ thống đã sẵn sàng cho ca trực tiếp theo.</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedTodayShiftId(nextShift.id)}
                          className="px-3 py-1.5 bg-[#7c4831] text-white rounded-xl text-[10px] font-black uppercase hover:bg-[#643621] shrink-0 cursor-pointer shadow-xs"
                        >
                          Chuyển ca
                        </button>
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>
            ) : !isShiftWindowOpen ? (
              <div className="p-4 bg-amber-50 text-[#7c4831] border border-amber-200/50 rounded-2xl text-center text-xs font-bold space-y-1">
                <AlertTriangle size={20} className="mx-auto text-amber-600 mb-1" />
                <p>Chưa đến giờ làm ca {currentShift.startTime} – {currentShift.endTime}.</p>
                <p className="text-[10px] text-gray-500 font-semibold">
                  Cổng vào ca sẽ tự động mở từ 30 phút trước khi ca trực bắt đầu.
                </p>
              </div>
            ) : isShiftWindowClosed ? (
              <div className="p-4 bg-gray-100 text-gray-600 border border-gray-200 rounded-2xl text-center text-xs font-bold space-y-1">
                <AlertTriangle size={20} className="mx-auto text-gray-500 mb-1" />
                <p>Ca trực {currentShift.startTime} – {currentShift.endTime} đã kết thúc.</p>
                <p className="text-[10px] text-gray-500 font-semibold">Ca này đã qua giờ kết thúc và được hệ thống tự ngưng ca.</p>
              </div>
            ) : !isThisShiftClockedIn ? (
              <div className="space-y-2">
                <button
                  onClick={handleClockIn}
                  disabled={isRequestingGps}
                  className="btn w-full py-3.5 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm transition-all active:scale-98 bg-[#7c4831] text-white hover:bg-[#643621] cursor-pointer"
                  id="clock-in"
                >
                  <Clock size={14} className={isRequestingGps ? "animate-spin" : ""} />
                  {isRequestingGps ? "ĐANG ĐỊNH VỊ GPS..." : `VÀO CA (${currentShift.startTime} – ${currentShift.endTime})`}
                </button>

                {/* NÚT KÍCH HOẠT LẠI YÊU CẦU DUYỆT GPS */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => triggerRequestGps(true)}
                    disabled={isRequestingGps}
                    className="flex-1 py-2 px-3 text-[11px] font-bold rounded-xl border border-[#7c4831]/25 bg-[#FAF9F6] text-[#7c4831] hover:bg-[#7c4831]/10 flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-98"
                    id="trigger-gps-perm-btn"
                    title="Bấm để trình duyệt hiển thị lại hộp thoại xin quyền GPS"
                  >
                    <Navigation size={12} className={isRequestingGps ? "animate-spin text-amber-600" : "text-[#7c4831]"} />
                    {isRequestingGps ? "Đang yêu cầu GPS..." : "Kích hoạt lại yêu cầu duyệt GPS"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowGpsHelpModal(true)}
                    className="py-2 px-2.5 text-[11px] font-bold rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 flex items-center justify-center gap-1 transition-all cursor-pointer"
                    title="Xem hướng dẫn bật quyền GPS trên điện thoại"
                  >
                    <HelpCircle size={13} />
                  </button>
                </div>

                {gpsDenied && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-1 anim-fadeUp">
                    <p className="font-bold flex items-center gap-1.5 text-amber-900">
                      <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                      Trình duyệt đang chặn định vị GPS!
                    </p>
                    <p className="text-[10px] text-amber-800 leading-normal">
                      Nếu bấm <strong>Kích hoạt lại yêu cầu GPS</strong> mà máy không hiện thông báo hỏi lại, bạn hãy bấm biểu tượng <strong>🔒</strong> trên thanh địa chỉ ➔ Bật <strong>Vị trí</strong>.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={handleClockOut}
                className="btn w-full py-3.5 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm transition-all active:scale-98 bg-[#7c4831] text-white hover:bg-[#643621]"
                id="clock-out"
              >
                <LogOut size={14} /> RA CA ({currentShift.startTime} – {currentShift.endTime})
              </button>
            )}
          </div>
        </div>

        {/* ĐỒNG ĐỘI LÀM CÙNG CA HÔM NAY */}
        {(() => {
          const allShiftsToday = (officialSchedulesList || []).filter(
            (s: any) => s.date === todayDateStr
          );
          const myCurrentShift = activeShiftNow || shiftsToday[0];
          const myStartFloat = myCurrentShift ? parseTimeToFloat(myCurrentShift.startTime) : -1;
          let myEndFloat = myCurrentShift ? parseTimeToFloat(myCurrentShift.endTime) : -1;
          if (myEndFloat < myStartFloat) myEndFloat += 24;

          // Các bạn làm cùng ca: ca trùng hoặc giao thoa thời gian
          const colleaguesSameShift = allShiftsToday.filter((s: any) => {
            if (isMyShift(s)) return false;
            if (!myCurrentShift) return true;
            let sStart = parseTimeToFloat(s.startTime);
            let sEnd = parseTimeToFloat(s.endTime);
            if (sEnd < sStart) sEnd += 24;
            return Math.max(sStart, myStartFloat) < Math.min(sEnd, myEndFloat);
          });

          const otherColleaguesToday = allShiftsToday.filter((s: any) => {
            if (isMyShift(s)) return false;
            return !colleaguesSameShift.some((c: any) => c.id === s.id);
          });

          return (
            <div className="card space-y-4 border border-[#7c4831]/15 bg-white rounded-3xl shadow-xs">
              <div className="flex items-center justify-between border-b border-gray-150/60 pb-3">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-[#7c4831]/10 text-[#7c4831] flex items-center justify-center text-sm font-black">👥</span>
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wide text-[#7c4831]">
                      Đồng đội làm cùng ca hôm nay
                    </h4>
                    <p className="text-[10px] text-gray-500 font-semibold mt-0.5">
                      {myCurrentShift ? `Ca trực của bạn: ${myCurrentShift.startTime} – ${myCurrentShift.endTime}` : `Tất cả nhân sự trực ngày ${todayDateStr}`}
                    </p>
                  </div>
                </div>
                <span className="pill text-[9px] font-black uppercase border bg-amber-50 text-[#7c4831] border-amber-200">
                  {colleaguesSameShift.length} nhân sự
                </span>
              </div>

              {colleaguesSameShift.length === 0 ? (
                <div className="py-5 text-center bg-[#FAF9F6] border border-dashed border-gray-200 rounded-2xl text-[10.5px] text-gray-500 font-bold space-y-1">
                  <p>👤 Ca này chỉ có bạn được xếp lịch trực.</p>
                  <p className="text-[9px] text-gray-400 font-normal">Chưa có nhân sự nào khác cùng ca với bạn hôm nay.</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {colleaguesSameShift.map((colleague: any) => {
                    const cSkill = colleague.skills && colleague.skills.length > 0 ? colleague.skills[0].name : "Nhân viên";
                    const cCrossesMidnight = parseTimeToFloat(colleague.endTime) < parseTimeToFloat(colleague.startTime);
                    const cIsLeaveApproved = (requests || []).some((r: any) => r.type === "leave" && r.targetShiftId === colleague.id && r.status === "approved");
                    const cIsShiftPassed = (() => {
                      const now = new Date();
                      const [sy, sm, sd] = (colleague.date || "").split("-").map(Number);
                      const [eh, em] = (colleague.endTime || "00:00").split(":").map(Number);
                      const [sh, smin] = (colleague.startTime || "00:00").split(":").map(Number);
                      const endDt = new Date(sy, (sm || 1) - 1, sd || 1, eh || 0, em || 0, 0);
                      if ((eh || 0) < (sh || 0) || (eh === sh && (em || 0) < (smin || 0))) {
                        endDt.setDate(endDt.getDate() + 1);
                      }
                      return now > endDt;
                    })();
                    const cHasClockedIn = !!(colleague.clockedIn || colleague.checkInTime);
                    const cHasClockedOut = !!(colleague.clockedOut || colleague.checkOutTime) || (cHasClockedIn && cIsShiftPassed);
                    const cIsAutoEnded = cHasClockedIn && !colleague.clockedOut && !colleague.checkOutTime && cIsShiftPassed;

                    return (
                      <div key={colleague.id} className="p-3 bg-[#FAF9F6] hover:bg-amber-50/40 border border-gray-200 rounded-2xl flex items-center justify-between gap-3 shadow-2xs transition-colors">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-white border border-[#7c4831]/20 flex items-center justify-center font-black text-sm text-[#7c4831] shadow-2xs shrink-0">
                            {colleague.staffName ? colleague.staffName.charAt(0) : "NV"}
                          </div>
                          <div className="min-w-0">
                            <div className="font-extrabold uppercase text-xs text-[#4B3621] truncate flex items-center gap-1.5">
                              <span className="truncate">{colleague.staffName}</span>
                              <span className="text-[8px] font-black px-1.5 py-0.5 rounded bg-[#7c4831]/10 text-[#7c4831] shrink-0">
                                {cSkill === "Pha chế" ? "☕ Pha chế" : cSkill === "Phục vụ" ? "🛎 Phục vụ" : cSkill === "Thu ngân" ? "💵 Thu ngân" : cSkill}
                              </span>
                            </div>
                            <div className="text-[10px] font-semibold text-gray-500 flex items-center gap-1.5 mt-0.5">
                              <Clock size={11} className="shrink-0 text-gray-400" />
                              <span>{colleague.startTime} – {colleague.endTime}{cCrossesMidnight ? " (Hôm sau)" : ""}</span>
                              {colleague.staffPhone && (
                                <a href={`tel:${colleague.staffPhone}`} className="text-[#7c4831] hover:underline font-mono text-[9.5px]">
                                  · 📞 {colleague.staffPhone}
                                </a>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {cIsLeaveApproved ? (
                            <span className="text-[8px] font-black uppercase text-rose-800 bg-rose-50 px-2 py-1 rounded-lg border border-rose-250">
                              🚨 Xin vắng
                            </span>
                          ) : cHasClockedOut ? (
                            <span className="text-[8px] font-black uppercase text-blue-800 bg-blue-50 px-2 py-1 rounded-lg border border-blue-250">
                              ✓ {cIsAutoEnded ? "Tự ngưng ca" : "Đã xong ca"}
                            </span>
                          ) : cHasClockedIn ? (
                            <span className="text-[8px] font-black uppercase text-emerald-800 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-250 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" />
                              Đang trực ({colleague.checkInTime ? colleague.checkInTime.slice(0, 5) : colleague.startTime})
                            </span>
                          ) : (
                            <span className="text-[8px] font-bold text-gray-500 bg-white px-2 py-1 rounded-lg border border-gray-250">
                              ⚪ Chưa vào ca
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Đồng nghiệp ca khác trong ngày */}
              {otherColleaguesToday.length > 0 && (
                <div className="pt-2 border-t border-gray-150/60 space-y-1.5">
                  <span className="text-[9px] font-black uppercase text-[#7c4831]/70 tracking-wider block">
                    Đồng nghiệp trực các ca khác hôm nay ({otherColleaguesToday.length}):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {otherColleaguesToday.map((other: any) => {
                      const oCross = parseTimeToFloat(other.endTime) < parseTimeToFloat(other.startTime);
                      return (
                        <div key={other.id} className="text-[9.5px] font-bold px-2 py-1 rounded-xl bg-gray-50 border border-gray-200/80 text-gray-700 flex items-center gap-1">
                          <span className="font-extrabold uppercase">{other.staffName}</span>
                          <span className="text-gray-400 font-mono text-[8.5px]">({other.startTime}–{other.endTime}{oCross ? " hôm sau" : ""})</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </div>
    );
  };

  // === SCHEDULE ===
  const SchedView = () => {
    const staffList = activeStaff ? [activeStaff, ...colleagues] : colleagues;
    const getMondayOfCurrentWeek = () => {
      const today = new Date();
      const day = today.getDay();
      const diff = today.getDate() - day + (day === 0 ? -6 : 1);
      return new Date(today.setDate(diff));
    };

    const getWeekDays = (offset: number) => {
      const monday = getMondayOfCurrentWeek();
      monday.setDate(monday.getDate() + offset * 7);
      const days = [];
      const labels = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
      for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        const dateStr = `${yyyy}-${mm}-${dd}`;
        days.push({
          dateStr,
          label: labels[i],
          dayNum: `${dd}/${mm}`
        });
      }
      return days;
    };

    const weekDays = getWeekDays(weekOffset);

    const handleRegisterFreeShift = async (e: React.FormEvent) => {
      e.preventDefault();
      const startVal = parseTimeToFloat(selectedStartHour);
      let rawEndVal = parseTimeToFloat(selectedEndHour);
      if (isOvernightReg) {
        rawEndVal += 24;
      }
      const duration = rawEndVal === startVal ? 0 : rawEndVal - startVal;
      if (duration < 4.0) {
        alert("Ca rảnh đăng ký phải tối thiểu 4 tiếng!");
        return;
      }
      if (isRegGateLocked) {
        alert("Cổng đăng ký ca rảnh hiện đang bị khóa!");
        return;
      }

      try {
        const myAvails = (availList || []).filter((a: any) => a.userId === activeStaff?.id);
        const existing = myAvails.find((a: any) => a.date === selectedDate);
        
        const body = {
          userId: activeStaff.id,
          locationId: activeLocation?.id || "govap-branch",
          date: selectedDate,
          startTime: selectedStartHour,
          endTime: selectedEndHour
        };

        const res = await fetch(`${getApiBaseUrl()}/api/attendance/availability`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body)
        });
        const data = await res.json();
        if (!res.ok) {
          alert(data.message || "Không thể đăng ký ca rảnh!");
          return;
        }
        alert("Đăng ký ca rảnh thành công!");
        setShowRegModal(false);
        fetchAvails();
      } catch (err) {
        console.error(err);
        alert("Lỗi kết nối khi đăng ký ca rảnh!");
      }
    };

    const handleDeleteAvail = async (availId: string) => {
      if (isRegGateLocked) {
        alert("Cổng đăng ký ca rảnh hiện đang bị khóa!");
        return;
      }
      if (!confirm("Xác nhận xóa ca rảnh này?")) return;

      try {
        const res = await fetch(`${getApiBaseUrl()}/api/attendance/availability/${availId}`, {
          method: "DELETE"
        });
        const data = await res.json();
        if (!res.ok) {
          alert(data.message || "Không thể xóa ca rảnh!");
          return;
        }
        alert("Xóa ca rảnh thành công!");
        fetchAvails();
      } catch (err) {
        console.error(err);
        alert("Lỗi kết nối khi xóa ca rảnh!");
      }
    };

    const shiftCategories = [
      { key: "sang", title: "SÁNG", hours: "06:00 - 12:00", startHour: 6, filter: (t: string) => parseTimeToFloat(t) >= 6 && parseTimeToFloat(t) < 12 },
      { key: "chieu", title: "CHIỀU", hours: "12:00 - 18:00", startHour: 12, filter: (t: string) => parseTimeToFloat(t) >= 12 && parseTimeToFloat(t) < 18 },
      { key: "toi", title: "TỐI", hours: "18:00 - 00:00", startHour: 18, filter: (t: string) => parseTimeToFloat(t) >= 18 && parseTimeToFloat(t) <= 24 && parseTimeToFloat(t) != 0 },
      { key: "khuya", title: "KHUYA", hours: "00:00 - 06:00", startHour: 0, filter: (t: string) => parseTimeToFloat(t) >= 0 && parseTimeToFloat(t) < 6 }
    ];

    const getStaffSkill = (idx: number) => {
      const skills = ["Pha chế", "Phục vụ", "Thu ngân"];
      return skills[idx % 3];
    };

    const getStaffColor = (idx: number) => {
      const colors = [
        { bg: "bg-[#FFF9E6] border-[#F3D9A2] text-[#7C5A14]", bar: "bg-[#E6A23C]" },
        { bg: "bg-[#EBF8F2] border-[#A3E2C9] text-[#1D6F4E]", bar: "bg-[#2ECC71]" },
        { bg: "bg-[#FDF2F2] border-[#F8B4B4] text-[#9B1C1C]", bar: "bg-[#E74C3C]" },
        { bg: "bg-[#F0F5FF] border-[#D0E2FF] text-[#0043CE]", bar: "bg-[#3F51B5]" },
        { bg: "bg-[#F2F1FD] border-[#D7D4FB] text-[#4F46E5]", bar: "bg-[#6366F1]" }
      ];
      return colors[idx % colors.length];
    };

    return (
      <div className="space-y-4 pb-28 anim-fadeUp text-[#4B3621]">
        {/* Header Title with responsive layout */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-[#7c4831]/10 pb-3">
          <div>
            <h3 className="text-base font-extrabold text-[#7c4831] uppercase tracking-wide">Lịch ca trực</h3>
            <p className="text-[11px] text-gray-500 font-semibold mt-0.5">
              Tuần {weekDays[0].dayNum} – {weekDays[6].dayNum}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {/* Week navigation */}
            <div className="flex gap-1 bg-[#FAF9F6] border border-gray-150 p-0.5 rounded-2xl">
              <button
                onClick={() => setWeekOffset(weekOffset - 1)}
                className="py-1 px-2.5 rounded-xl text-[10px] font-bold text-[#4B3621] hover:bg-[#7c4831]/5"
              >
                Trước
              </button>
              <button
                onClick={() => setWeekOffset(0)}
                className={`py-1 px-2.5 rounded-xl text-[10px] font-bold transition-all ${weekOffset === 0
                  ? "bg-[#7c4831] text-white shadow-xs"
                  : "text-[#4B3621] hover:bg-[#7c4831]/5"
                  }`}
              >
                Hiện tại
              </button>
              <button
                onClick={() => setWeekOffset(weekOffset + 1)}
                className={`py-1 px-2.5 rounded-xl text-[10px] font-bold transition-all ${weekOffset === 1
                  ? "bg-[#7c4831] text-white shadow-xs"
                  : "text-[#4B3621] hover:bg-[#7c4831]/5"
                  }`}
              >
                Sau
              </button>
            </div>
            {isRegGateLocked && (
              <span className="pill pill-red border text-[9px] font-bold">🔒 Cổng khóa</span>
            )}
          </div>
        </div>

        {/* Sub-tab navigation */}
        <div className="flex p-1 bg-stone-100/90 border border-gray-200 rounded-2xl gap-1">
          <button
            type="button"
            onClick={() => setSchedSubTab("official")}
            className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-2 ${
              schedSubTab === "official"
                ? "bg-[#7c4831] text-white shadow-xs"
                : "text-gray-600 hover:text-[#7c4831] hover:bg-white/60"
            }`}
          >
            <Calendar size={13} />
            Lịch trực chính thức
          </button>
          <button
            type="button"
            onClick={() => setSchedSubTab("free")}
            className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-2 ${
              schedSubTab === "free"
                ? "bg-[#7c4831] text-white shadow-xs"
                : "text-gray-600 hover:text-[#7c4831] hover:bg-white/60"
            }`}
          >
            <Clock size={13} />
            Đăng ký ca rảnh
          </button>
        </div>

        {/* TAB 1: BẢNG LỊCH TRỰC CHÍNH THỨC */}
        {schedSubTab === "official" && (
          <div className="space-y-3">
            {/* Legend guide */}
            <div className="card p-3 bg-[#FAF9F6] border border-gray-150 rounded-2xl flex flex-wrap justify-center gap-4 md:gap-6 text-[9px] md:text-[10px] font-extrabold uppercase text-[#7c4831]">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block" />
                <span>Đang trực (Trong ca)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-blue-500 inline-block" />
                <span>Đã hoàn thành / Tự ngưng ca</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-gray-400 inline-block" />
                <span>Chưa chấm công</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-rose-500 inline-block" />
                <span>Xin vắng</span>
              </div>
            </div>

            <div className="card p-0 overflow-hidden border border-gray-200 shadow-md bg-white w-full rounded-3xl">
              <div className="p-3 border-b border-gray-150 bg-[#FAF9F6] flex justify-between items-center">
                <div>
                  <h4 className="text-xs font-black uppercase text-[#7c4831]">Bảng Phân Công Lịch Trực (Toàn Chi Nhánh)</h4>
                  <p className="text-[9px] text-[#7c4831]/70 font-semibold mt-0.5">Xem tất cả đồng đội làm cùng ca và các ca làm việc trong tuần</p>
                </div>
              </div>

              <div className="overflow-x-auto w-full" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-x pan-y" }}>
                <table className="w-full min-w-[750px] text-center border-collapse">
                  <thead>
                    <tr className="bg-stone-50 border-b border-gray-150 text-[#7c4831] text-[10px] font-black uppercase tracking-wider">
                      <th className="p-3 text-left w-[110px] min-w-[110px] whitespace-nowrap bg-stone-100/50">Buổi ca</th>
                      {weekDays.map(day => (
                        <th key={day.dateStr} className="p-2 border-l border-gray-200">
                          <div className="text-[10px]">{day.label}</div>
                          <div className="text-gray-400 text-[9px] font-bold mt-0.5">{day.dayNum}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-150 text-[11px] font-bold text-[#4B3621]">
                    {shiftCategories.map(cat => (
                      <tr key={cat.key} className="hover:bg-stone-50/30 transition-colors">
                        <td className="p-3 text-left bg-stone-50/40 w-[110px] min-w-[110px] whitespace-nowrap">
                          <div className="font-extrabold text-xs uppercase text-[#7c4831]">{cat.title}</div>
                          <div className="text-[9px] text-gray-400 font-semibold mt-0.5">{cat.hours}</div>
                        </td>
                        {weekDays.map(day => {
                          const cellScheds = (officialSchedulesList || []).filter(
                            (s: any) => s.date === day.dateStr && getPrimaryShiftCategoryKey(s.startTime, s.endTime) === cat.key
                          );

                          return (
                            <td key={day.dateStr} className="p-2 border-l border-gray-150 align-top text-left min-w-[125px]">
                              <div className="space-y-1.5 min-h-[95px] flex flex-col justify-start">
                                {cellScheds.length === 0 ? (
                                  <div className="py-7 px-1 text-center border border-dashed border-gray-200 rounded-2xl text-[8px] text-gray-400 font-extrabold uppercase select-none flex-grow flex items-center justify-center">
                                    Trống
                                  </div>
                                ) : (
                                  cellScheds.map((sched: any) => {
                                    const isMe = isMyShift(sched);
                                    const skill = sched.skills && sched.skills.length > 0 ? sched.skills[0].name : "Nhân viên";
                                    const crossesMidnight = parseTimeToFloat(sched.endTime) < parseTimeToFloat(sched.startTime);
                                    const isLeaveApproved = (requests || []).some((r: any) => r.type === "leave" && r.targetShiftId === sched.id && r.status === "approved");

                                    const isShiftPassed = (() => {
                                      const now = new Date();
                                      const [sy, sm, sd] = (sched.date || "").split("-").map(Number);
                                      const [eh, em] = (sched.endTime || "00:00").split(":").map(Number);
                                      const [sh, smin] = (sched.startTime || "00:00").split(":").map(Number);
                                      const endDt = new Date(sy, (sm || 1) - 1, sd || 1, eh || 0, em || 0, 0);
                                      if ((eh || 0) < (sh || 0) || (eh === sh && (em || 0) < (smin || 0))) {
                                        endDt.setDate(endDt.getDate() + 1);
                                      }
                                      return now > endDt;
                                    })();

                                    const hasClockedIn = !!(sched.clockedIn || sched.checkInTime);
                                    const hasClockedOut = !!(sched.clockedOut || sched.checkOutTime) || (hasClockedIn && isShiftPassed);
                                    const isAutoEnded = hasClockedIn && !sched.clockedOut && !sched.checkOutTime && isShiftPassed;

                                    return (
                                      <div
                                        key={sched.id}
                                        className={`p-2 rounded-2xl border ${
                                          isMe
                                            ? "border-2 border-blue-500 bg-[#E6F4FE] shadow-xs ring-1 ring-blue-400/30"
                                            : "border-amber-200/90 bg-[#FFF9E6]"
                                        } space-y-1 shadow-2xs transition-all`}
                                      >
                                        <div className="font-extrabold uppercase text-[9.5px] tracking-tight truncate flex items-center justify-between gap-1">
                                          <span className="truncate flex items-center gap-1">
                                            {isMe && <span className="text-blue-600 font-black">⭐</span>}
                                            <span className={isMe ? "text-blue-900 font-black" : "text-[#4B3621]"}>
                                              {isMe ? `${sched.staffName} (Bạn)` : sched.staffName}
                                            </span>
                                          </span>
                                          <span className={`text-[7.5px] px-1 py-0.2 rounded font-black shrink-0 ${isMe ? "bg-blue-200 text-blue-900" : "bg-black/5 text-[#7c4831]"}`}>
                                            {skill}
                                          </span>
                                        </div>
                                        <div className="text-[8.5px] font-black opacity-85 flex items-center gap-1 text-[#4B3621]">
                                          <Clock size={11} className="shrink-0" />
                                          <span>{sched.startTime} – {sched.endTime}{crossesMidnight ? " (Hôm sau)" : ""}</span>
                                        </div>

                                        {/* Trạng thái chấm công */}
                                        {isLeaveApproved ? (
                                          <div className="text-[7.5px] font-black uppercase text-rose-800 bg-rose-50 px-1.5 py-0.5 rounded-md border border-rose-250 w-fit">
                                            🚨 Xin vắng
                                          </div>
                                        ) : hasClockedOut ? (
                                          <div className="text-[7.5px] font-black uppercase text-blue-800 bg-blue-50 px-1.5 py-0.5 rounded-md border border-blue-250 w-fit">
                                            ✓ {isAutoEnded ? "Tự ngưng ca" : "Đã hoàn thành"}
                                          </div>
                                        ) : hasClockedIn ? (
                                          <div className="text-[7.5px] font-black uppercase text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded-md border border-emerald-250 w-fit">
                                            🟢 Đang trực ({sched.checkInTime ? sched.checkInTime.slice(0, 5) : sched.startTime})
                                          </div>
                                        ) : isShiftPassed ? (
                                          <div className="text-[7.5px] font-bold text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded-md border border-gray-250 w-fit">
                                            ⚪ Chưa chấm công
                                          </div>
                                        ) : (
                                          <div className="text-[7.5px] font-bold text-gray-500 bg-white/80 px-1.5 py-0.5 rounded-md border border-gray-250 w-fit">
                                            ⚪ Lịch trực
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: BẢNG ĐĂNG KÝ KHUNG GIỜ RẢNH */}
        {schedSubTab === "free" && (
          <div className="space-y-3">
            {/* Info Legend */}
            <div className="card p-3 bg-[#FAF9F6] border border-gray-150 rounded-2xl flex flex-wrap gap-x-4 gap-y-2 text-[9px] font-black uppercase text-[#7c4831]">
              <span>💡 Nhấn vào ngày bất kỳ trên bảng để đăng ký hoặc chỉnh sửa ca rảnh</span>
            </div>

            <div className="card p-0 overflow-hidden border border-gray-150 shadow-sm bg-white rounded-3xl">
          <div className="overflow-x-auto" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-x pan-y" }}>
            <table className="w-full border-collapse text-left min-w-[700px]">
              <thead>
                <tr className="border-b border-gray-150 bg-[#FAF9F6] text-center text-[10px] font-black uppercase text-gray-500 tracking-wider">
                  <th className="p-3 text-left w-[110px] min-w-[110px] bg-stone-50/50">Ca</th>
                  {weekDays.map(day => (
                    <th key={day.dateStr} className="p-3 border-l border-gray-150">
                      <div className="text-[10px]">{day.label}</div>
                      <div className="text-gray-400 text-[9px] font-bold mt-0.5">{day.dayNum}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-150 text-[11px] font-bold text-[#4B3621]">
                {shiftCategories.map(cat => (
                  <tr key={cat.key} className="hover:bg-stone-50/30 transition-colors">
                    <td className="p-3 text-left bg-stone-50/30 w-[110px] min-w-[110px] whitespace-nowrap">
                      <div className="font-extrabold text-xs uppercase text-[#7c4831]">{cat.title}</div>
                      <div className="text-[9px] text-gray-400 font-semibold mt-0.5">{cat.hours}</div>
                    </td>
                    {weekDays.map(day => {
                      const avails = (availList || []).filter((a: any) => a.date === day.dateStr && cat.filter(a.startTime)).filter((v: any, i: number, arr: any[]) => arr.findIndex(t => t.id === v.id) === i);
                      
                      // Check if this category has already been scheduled/chốt by some other staff member
                      const hasOfficialInCat = (officialSchedulesList || []).some(
                        (s: any) => s.date === day.dateStr && getPrimaryShiftCategoryKey(s.startTime, s.endTime) === cat.key
                      );

                      return (
                        <td
                          key={day.dateStr}
                          onClick={() => {
                            if (isRegGateLocked) {
                              alert("Cổng đăng ký ca rảnh hiện đang bị khóa!");
                              return;
                            }
                            
                            if (hasOfficialInCat) {
                              alert("Ca làm việc này đã được quản lý chốt nhân sự trực, không thể đăng ký rảnh thêm!");
                              return;
                            }
                            
                            // Check if they already have an official schedule chốt
                            const myOfficial = (officialSchedulesList || []).find((sc: any) => isMyShift(sc) && sc.date === day.dateStr);
                            if (myOfficial) {
                              alert("Lịch ngày này đã được quản lý chốt chính thức, không thể thay đổi ca rảnh!");
                              return;
                            }

                            setSelectedDate(day.dateStr);
                            setShiftDate(day.dateStr);

                            // Pre-fill existing avails if any
                            const myExisting = (availList || []).find((a: any) => a.userId === activeStaff?.id && a.date === day.dateStr);
                            if (myExisting) {
                              setSelectedStartHour(myExisting.startTime);
                              setSelectedEndHour(myExisting.endTime);
                              setIsOvernightReg(parseTimeToFloat(myExisting.endTime) < parseTimeToFloat(myExisting.startTime));
                            } else {
                              // Default start based on category
                              if (cat.key === "sang") {
                                setSelectedStartHour("06:00");
                                setSelectedEndHour("12:00");
                              } else if (cat.key === "chieu") {
                                setSelectedStartHour("12:00");
                                setSelectedEndHour("18:00");
                              } else if (cat.key === "toi") {
                                setSelectedStartHour("18:00");
                                setSelectedEndHour("23:00");
                              } else {
                                setSelectedStartHour("23:00");
                                setSelectedEndHour("07:00");
                              }
                              setIsOvernightReg(cat.key === "khuya" || cat.key === "toi");
                            }
                            setShowRegModal(true);
                          }}
                          className={`p-2 border-l border-gray-150 align-top text-left min-w-[125px] ${
                            hasOfficialInCat ? "bg-stone-50 cursor-not-allowed opacity-80" : "cursor-pointer hover:bg-[#7c4831]/5 transition-colors"
                          }`}
                        >
                          <div className="space-y-2 min-h-[95px] flex flex-col justify-start">
                            {(() => {
                              const cellOfficials = (officialSchedulesList || []).filter((s: any) => s.date === day.dateStr && getPrimaryShiftCategoryKey(s.startTime, s.endTime) === cat.key);
                              if (avails.length === 0) {
                                if (hasOfficialInCat || cellOfficials.length > 0) {
                                  return (
                                    <div className="py-5 px-1.5 text-center border border-dashed border-stone-250 bg-stone-100/90 rounded-2xl text-[8px] text-stone-600 font-extrabold uppercase select-none flex-grow flex flex-col items-center justify-center gap-1">
                                      <span className="text-stone-500 font-black">🔒 Đã chốt ca</span>
                                      <span className="text-[8.5px] font-black text-[#7c4831] normal-case line-clamp-2 max-w-[110px]" title={cellOfficials.map((o: any) => o.staffName).join(", ")}>
                                        {cellOfficials.map((o: any) => o.staffName).join(", ") || "Đã có người trực"}
                                      </span>
                                    </div>
                                  );
                                }
                                return (
                                  <div className="py-7 px-1 text-center border border-dashed border-gray-200 rounded-2xl text-[8px] text-gray-400 font-extrabold uppercase select-none flex-grow flex items-center justify-center">
                                    Trống
                                  </div>
                                );
                              }
                              return null;
                            })() || (
                              avails.map((avail: any) => {
                                const sIdx = (staffList || []).findIndex((s: any) => s.id === avail.userId);
                                const isMe = avail.userId === activeStaff?.id;
                                const staffName = isMe ? "Bạn" : (avail.userFullName || "Nhân viên");
                                const skill = getStaffSkill(sIdx === -1 ? 0 : sIdx);
                                const col = getStaffColor(sIdx === -1 ? 0 : sIdx);
                                const crossesMidnight = parseTimeToFloat(avail.endTime) < parseTimeToFloat(avail.startTime);

                                // Check if this candidate is scheduled on this day
                                const dayScheds = (officialSchedulesList || []).filter((sc: any) => sc.userId === avail.userId && sc.date === day.dateStr);
                                const currentSched = dayScheds.find((sc: any) => {
                                  let ss = parseTimeToFloat(sc.startTime);
                                  let se = parseTimeToFloat(sc.endTime);
                                  if (se < ss) se += 24;
                                  let as = parseTimeToFloat(avail.startTime);
                                  let ae = parseTimeToFloat(avail.endTime);
                                  if (ae < as) ae += 24;
                                  return ss >= as && se <= ae;
                                });

                                return (
                                  <div key={avail.id} className={`p-2 rounded-xl border ${isMe ? 'border-2 border-dashed border-blue-500 bg-[#E6F4FE]' : col.bg} space-y-1 shadow-2xs relative`}>
                                    {isMe && !isRegGateLocked && !currentSched && (
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleDeleteAvail(avail.id);
                                        }}
                                        className="absolute -top-1 -right-1 bg-rose-500 hover:bg-rose-600 text-white w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-black pointer-events-auto cursor-pointer shadow-xs border border-white z-20"
                                        title="Xóa ca rảnh của bạn"
                                      >
                                        ×
                                      </button>
                                    )}
                                    <div className="font-extrabold uppercase text-[9px] tracking-tight truncate flex items-center gap-1 pr-3">
                                      <span>{isMe ? "⭐" : (skill === "Pha chế" ? "☕" : skill === "Phục vụ" ? "🛎" : "💵")}</span>
                                      <span>{staffName}</span>
                                    </div>
                                    <div className="text-[8px] font-black opacity-80">
                                      {avail.startTime} - {avail.endTime}{crossesMidnight ? " (Hôm sau)" : ""}
                                    </div>
                                    
                                    {/* Scheduling status badge */}
                                    {currentSched ? (
                                      (() => {
                                        const isLeaveApprovedForColleague = (requests || []).some((r: any) => r.type === "leave" && r.targetShiftId === currentSched?.id && r.status === "approved");
                                        if (isLeaveApprovedForColleague) {
                                          return (
                                            <div className="text-[7.5px] font-black uppercase text-rose-800 bg-rose-50/90 px-1 py-0.5 rounded-md border border-rose-250 w-fit">
                                              🚨 XIN VẮNG
                                            </div>
                                          );
                                        }
                                        return (
                                          <div className="text-[7.5px] font-black uppercase text-emerald-800 bg-emerald-50/90 px-1 py-0.5 rounded-md border border-emerald-250 w-fit">
                                            🟢 Đã chốt: {currentSched.startTime}-{currentSched.endTime}{parseTimeToFloat(currentSched.endTime) < parseTimeToFloat(currentSched.startTime) ? " (Hôm sau)" : ""}
                                          </div>
                                        );
                                      })()
                                    ) : (
                                      <div className="text-[7.5px] font-black uppercase text-gray-500 bg-stone-50/90 px-1 py-0.5 rounded-md border border-stone-200 w-fit">
                                        ⚪ Chưa chốt
                                      </div>
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
          </div>
        )}

        {/* REGISTRATION MODAL WITH FIXED OVERLAY CLASS */}
        {showRegModal && (
          <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[9999] p-4 anim-fadeIn">
            <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl relative space-y-4 anim-scaleUp">
              <h3 className="text-sm font-black uppercase text-[#7c4831] border-b pb-2">
                ĐĂNG KÝ KHUNG GIỜ RẢNH
              </h3>
              <form onSubmit={handleRegisterFreeShift} className="space-y-3.5">
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase block mb-1">Ngày đăng ký</label>
                  <select
                    value={selectedDate}
                    onChange={(e) => {
                      setSelectedDate(e.target.value);
                      setShiftDate(e.target.value);
                    }}
                    className="select text-xs font-bold w-full p-2.5 border border-gray-250 rounded-2xl bg-white"
                  >
                    {weekDays.map(d => (
                      <option key={d.dateStr} value={d.dateStr}>{d.label} ({d.dayNum})</option>
                    ))}
                  </select>
                </div>

                {(() => {
                  const hoursList = [];
                  for (let h = 0; h < 24; h++) {
                    const hh = String(h).padStart(2, '0');
                    hoursList.push(`${hh}:00`);
                    hoursList.push(`${hh}:30`);
                  }
                  return (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-gray-500 uppercase block mb-1">Bắt đầu</label>
                        <select
                          value={selectedStartHour}
                          onChange={(e) => setSelectedStartHour(e.target.value)}
                          className="select text-xs font-bold w-full p-2.5 border border-gray-250 rounded-2xl bg-white"
                        >
                          {hoursList.map(t => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-gray-500 uppercase block mb-1">Kết thúc</label>
                        <select
                          value={selectedEndHour}
                          onChange={(e) => setSelectedEndHour(e.target.value)}
                          className="select text-xs font-bold w-full p-2.5 border border-gray-250 rounded-2xl bg-white"
                        >
                          {hoursList.map(t => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="overnight-chk"
                    checked={isOvernightReg}
                    onChange={(e) => setIsOvernightReg(e.target.checked)}
                    className="checkbox"
                  />
                  <label htmlFor="overnight-chk" className="text-[10px] font-bold text-gray-600 uppercase select-none cursor-pointer">
                    Ca qua đêm (Kết thúc vào hôm sau)
                  </label>
                </div>

                <div className="flex gap-2 justify-end pt-2 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => setShowRegModal(false)}
                    className="px-4 py-2 rounded-2xl border border-gray-300 text-xs font-bold text-gray-600 hover:bg-gray-100 cursor-pointer"
                  >
                    HỦY
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#7c4831] hover:bg-[#633926] text-white rounded-2xl text-xs font-black uppercase cursor-pointer"
                  >
                    ĐỒNG Ý
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  };
  // === REQUESTS ===
  const ReqView = () => {
    const myReqs = requests?.filter((r: any) => r.userId === activeStaff?.id || r.staffId === activeStaff?.id || r.swapWithStaffId === activeStaff?.id) || [];

    const handleExtensionAction = async (id: string, action: "accept" | "reject") => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/attendance/requests/${id}/${action}-extension`, {
          method: "POST",
          headers: { "Content-Type": "application/json" }
        });
        if (res.ok) {
          alert(`Đã ${action === "accept" ? "chấp nhận" : "từ chối"} kéo ca thành công!`);
          window.location.reload();
        } else {
          const data = await res.json();
          alert(data.message || "Có lỗi xảy ra");
        }
      } catch (err) {
        console.error(err);
        alert("Có lỗi xảy ra khi thực hiện hành động này");
      }
    };

    const handleSwapAction = async (id: string, action: "accept" | "reject") => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/attendance/requests/${id}/${action}-swap`, {
          method: "POST",
          headers: { "Content-Type": "application/json" }
        });
        if (res.ok) {
          alert(`Đã ${action === "accept" ? "duyệt đơn đổi ca thành công! Lịch trực của hai bạn đã tự động đổi cho nhau." : "từ chối đổi ca!"}`);
          window.location.reload();
        } else {
          const data = await res.json();
          alert(data.message || "Có lỗi xảy ra");
        }
      } catch (err) {
        console.error(err);
        alert("Có lỗi xảy ra khi thực hiện hành động này");
      }
    };
    const formatShiftDisplay = (sched: any) => {
      const daysOfWeek = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
      const startDate = new Date(sched.date);
      const startDayStr = daysOfWeek[startDate.getDay()];
      const startHour = sched.startTime.slice(0, 5);
      const endHour = sched.endTime.slice(0, 5);

      const isOvernight = parseTimeToFloat(sched.endTime) < parseTimeToFloat(sched.startTime);
      let displayStr = "";
      if (isOvernight) {
        const endDate = new Date(startDate);
        endDate.setDate(endDate.getDate() + 1);
        const endDayStr = daysOfWeek[endDate.getDay()];
        displayStr = `${startDayStr} (${sched.date}) ${startHour} - ${endDayStr} (${endDate.toISOString().split('T')[0]}) ${endHour}`;
      } else {
        displayStr = `${startDayStr} (${sched.date}) ${startHour} - ${endHour}`;
      }
      
      if (sched.originalStartTime || sched.originalEndTime || (sched.extensionDurationMinutes && sched.extensionDurationMinutes > 0)) {
         const origStart = sched.originalStartTime ? sched.originalStartTime.slice(0, 5) : startHour;
         const origEnd = sched.originalEndTime ? sched.originalEndTime.slice(0, 5) : endHour;
         displayStr += ` (Gốc: ${origStart} - ${origEnd})`;
      }
      
      return displayStr;
    };

    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const todayStr = `${year}-${month}-${day}`;

    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const currentTimeStr = `${hours}:${minutes}`;

    const isShiftInFuture = (s: any) => {
      if (s.date > todayStr) return true;
      if (s.date === todayStr) {
        return s.endTime > currentTimeStr;
      }
      return false;
    };

    const isOverlap = (s1: any, s2: any) => {
      const parseTimeToDate = (dateStr: string, timeStr: string) => {
        const parts = timeStr.split(":");
        const hour = parseInt(parts[0], 10);
        const min = parseInt(parts[1], 10);
        const d = new Date(dateStr);
        d.setHours(hour, min, 0, 0);
        return d;
      };

      const start1 = parseTimeToDate(s1.date, s1.startTime);
      let end1 = parseTimeToDate(s1.date, s1.endTime);
      if (parseTimeToFloat(s1.endTime) < parseTimeToFloat(s1.startTime)) {
        end1.setDate(end1.getDate() + 1);
      }

      const start2 = parseTimeToDate(s2.date, s2.startTime);
      let end2 = parseTimeToDate(s2.date, s2.endTime);
      if (parseTimeToFloat(s2.endTime) < parseTimeToFloat(s2.startTime)) {
        end2.setDate(end2.getDate() + 1);
      }

      return start1 < end2 && start2 < end1;
    };

    const myOfficialShifts = (officialSchedulesList || []).filter(
      (s: any) => isMyShift(s)
    );

    const myEligibleShifts = (officialSchedulesList || []).filter(
      (s: any) => {
        if (!isMyShift(s) || s.date !== reqDate) return false;
        if (reqType === "extension") {
          // Kéo ca: ca bản thân phải có trong ngày, chưa checkout (có thể đang làm / đã checkin hoặc ca sắp làm)
          return !s.clockedOut && !s.checkOutTime && (s.clockedIn || isShiftInFuture(s));
        }
        return !s.clockedIn && isShiftInFuture(s);
      }
    );

    const colleagueEligibleShifts = (officialSchedulesList || []).filter(
      (s: any) => {
        if (s.userId !== swapWithStaffId || s.date !== swapColleagueDate) {
          return false;
        }
        if (reqType === "extension") {
          // Kéo ca: người kéo ca là người đang làm (đã checkin) hoặc có ca làm, chưa checkout
          return !s.clockedOut && !s.checkOutTime && (s.clockedIn || isShiftInFuture(s));
        }
        if (s.clockedIn || !isShiftInFuture(s)) {
          return false;
        }
        const overlapsWithMe = myOfficialShifts.some(myShift => isOverlap(s, myShift));
        return !overlapsWithMe;
      }
    );

    const incomingReqs = (requests || []).filter((r: any) => r.swapWithStaffId === activeStaff?.id);
    const outgoingReqs = (requests || []).filter((r: any) => r.userId === activeStaff?.id || (r.staffId === activeStaff?.id && r.swapWithStaffId !== activeStaff?.id));

    return (
      <div className="space-y-4 pb-28 anim-fadeUp">
        <div className="card"><h3 className="text-base font-bold text-[#7c4831] uppercase">Đơn Yêu Cầu Nhân Sự</h3></div>

        <form onSubmit={handleReq} className="card space-y-3">
          <h4 className="text-[10px] font-bold text-[#7c4831] uppercase tracking-wider flex items-center gap-1.5">
            <FileText size={12} className="text-[#7c4831]" /> Gửi đơn yêu cầu mới
          </h4>
          <select
            value={reqType}
            onChange={e => {
              setReqType(e.target.value as any);
              setSwapShiftId("");
              setSwapStaffName("");
              setTargetShiftId("");
              setSwapWithStaffId("");
              setSwapWithShiftId("");
              setExtensionDurationMinutes("");
            }}
            className="input w-full text-sm cursor-pointer font-semibold"
            id="req-type"
          >
            <option value="leave">Xin vắng mặt ca trực</option>
            <option value="swap">Đăng ký đổi ca trực</option>
            <option value="extension">Xin kéo ca trực</option>
          </select>

          {reqType === "leave" && (
            <select
              required
              value={targetShiftId}
              onChange={e => {
                const shiftId = e.target.value;
                setTargetShiftId(shiftId);
                const matchedShift = (officialSchedulesList || []).find((s: any) => s.id === shiftId);
                if (matchedShift) {
                  setReqDate(matchedShift.date);
                } else {
                  setReqDate("");
                }
              }}
              className="input w-full text-sm cursor-pointer font-semibold"
            >
              <option value="">Chọn ca muốn xin nghỉ...</option>
              {(() => {
                return (officialSchedulesList || [])
                  .filter((s: any) => isMyShift(s) && !s.clockedIn && isShiftInFuture(s))
                  .map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.date} (Ca: {s.startTime} - {s.endTime})
                    </option>
                  ));
              })()}
            </select>
          )}

          {(reqType === "swap" || reqType === "extension") && (
            <input
              type="date"
              required
              value={reqDate}
              onChange={e => {
                setReqDate(e.target.value);
                if (reqType === "extension") {
                  setSwapColleagueDate(e.target.value);
                }
                setTargetShiftId("");
                setSwapWithShiftId("");
              }}
              className="input w-full text-sm font-semibold"
              id="req-date"
            />
          )}

          {/* Swap selects shown under date only if date is chosen */}
          {(reqType === "swap" || reqType === "extension") && (
            <>
              {/* Own shifts collapsible list */}
              <div className="border border-[#7c4831]/10 rounded-2xl p-3 bg-[#FAF9F6]/50">
                <div
                  className="flex justify-between items-center cursor-pointer pb-2 border-b border-[#7c4831]/5"
                  onClick={() => setOwnShiftsCollapsed(!ownShiftsCollapsed)}
                >
                  <span className="text-[10px] font-bold text-[#7c4831] uppercase tracking-wider">Ca làm của bạn ({myEligibleShifts.length})</span>
                  <span className="text-[10px] text-[#7c4831]/60 font-bold">{ownShiftsCollapsed ? "▼ Hiện" : "▲ Ẩn"}</span>
                </div>
                {!ownShiftsCollapsed && (
                  <div className="space-y-2 mt-2 max-h-48 overflow-y-auto">
                    {myEligibleShifts.length === 0 ? (
                      <p className="text-[10px] text-gray-500 italic mt-1">Không có ca trực phù hợp trong ngày này.</p>
                    ) : (
                      myEligibleShifts.map((s: any) => (
                        <label
                          key={s.id}
                          className={`flex items-center justify-between p-2.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${targetShiftId === s.id
                            ? "bg-[#7c4831]/5 border-[#7c4831]"
                            : "bg-white border-gray-200 hover:bg-gray-50"
                            }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="radio"
                              name="ownShift"
                              value={s.id}
                              checked={targetShiftId === s.id}
                              onChange={() => setTargetShiftId(s.id)}
                              className="accent-[#7c4831]"
                            />
                            <span>{formatShiftDisplay(s)}</span>
                          </div>
                          {s.clockedIn && !s.clockedOut && (
                            <span className="px-2 py-0.5 text-[9px] font-bold rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 shrink-0">
                              Đang làm (Đã check-in)
                            </span>
                          )}
                        </label>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Colleague selection */}
              <select
                required
                value={swapWithStaffId}
                onChange={e => {
                  const selectedId = e.target.value;
                  setSwapWithStaffId(selectedId);
                  const matched = colleagues.find(c => c.id === selectedId);
                  setSwapStaffName(matched ? matched.fullName : "");
                  setSwapWithShiftId("");
                }}
                className="input w-full text-sm font-semibold cursor-pointer"
              >
                <option value="">{reqType === "extension" ? "Chọn đồng nghiệp muốn kéo ca" : "Chọn đồng nghiệp muốn đổi ca"}</option>
                {colleagues.map((c: any) => {
                  const isWorking = (officialSchedulesList || []).some(
                    (s: any) => s.userId === c.id && s.date === (swapColleagueDate || reqDate || todayStr) && s.clockedIn && !s.clockedOut
                  );
                  return (
                    <option key={c.id} value={c.id}>
                      {c.fullName} {isWorking ? "🟢 (Đang làm việc - Đã check-in)" : ""}
                    </option>
                  );
                })}
              </select>

              {/* Colleague date selection */}
              {swapWithStaffId && (
                <div className="space-y-1">
                  <label className="text-[9px] font-black uppercase text-[#7c4831] block">
                    {reqType === "extension" ? "Ngày trực của đồng nghiệp muốn kéo ca" : "Ngày trực của đồng nghiệp muốn đổi ca"}
                  </label>
                  <input
                    type="date"
                    required
                    value={swapColleagueDate}
                    onChange={e => {
                      setSwapColleagueDate(e.target.value);
                      setSwapWithShiftId("");
                    }}
                    className="input w-full text-sm font-semibold"
                  />
                </div>
              )}

              {/* Colleague shifts collapsible list */}
              {swapWithStaffId && (
                <div className="border border-[#7c4831]/10 rounded-2xl p-3 bg-[#FAF9F6]/50">
                  <div
                    className="flex justify-between items-center cursor-pointer pb-2 border-b border-[#7c4831]/5"
                    onClick={() => setColleagueShiftsCollapsed(!colleagueShiftsCollapsed)}
                  >
                    <span className="text-[10px] font-bold text-[#7c4831] uppercase tracking-wider">Ca làm của {swapStaffName} ({colleagueEligibleShifts.length})</span>
                    <span className="text-[10px] text-[#7c4831]/60 font-bold">{colleagueShiftsCollapsed ? "▼ Hiện" : "▲ Ẩn"}</span>
                  </div>
                  {!colleagueShiftsCollapsed && (
                    <div className="space-y-2 mt-2 max-h-48 overflow-y-auto">
                      {reqType === "extension" && (
                        <label
                          className={`flex items-center justify-between p-2.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                            !swapWithShiftId
                              ? "bg-[#7c4831]/5 border-[#7c4831]"
                              : "bg-white border-gray-200 hover:bg-gray-50"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="radio"
                              name="colleagueShift"
                              value=""
                              checked={!swapWithShiftId}
                              onChange={() => setSwapWithShiftId("")}
                              className="accent-[#7c4831]"
                            />
                            <span className="text-[#7c4831] font-bold">✨ Không gắn ca (Đồng nghiệp có mặt tại quán / Ngoại ca)</span>
                          </div>
                          <span className="px-2 py-0.5 text-[8.5px] font-bold rounded-full bg-amber-100 text-amber-800 border border-amber-300 shrink-0">
                            Linh hoạt
                          </span>
                        </label>
                      )}
                      {colleagueEligibleShifts.length === 0 ? (
                        reqType === "extension" ? null : (
                          <p className="text-[10px] text-gray-500 italic mt-1">Đồng nghiệp này không có ca trực phù hợp trong ngày này.</p>
                        )
                      ) : (
                        colleagueEligibleShifts.map((s: any) => (
                          <label
                            key={s.id}
                            className={`flex items-center justify-between p-2.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${swapWithShiftId === s.id
                              ? "bg-[#7c4831]/5 border-[#7c4831]"
                              : "bg-white border-gray-200 hover:bg-gray-50"
                              }`}
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="radio"
                                name="colleagueShift"
                                value={s.id}
                                checked={swapWithShiftId === s.id}
                                onChange={() => setSwapWithShiftId(s.id)}
                                className="accent-[#7c4831]"
                              />
                              <span>{formatShiftDisplay(s)}</span>
                            </div>
                            {s.clockedIn && !s.clockedOut && (
                              <span className="px-2 py-0.5 text-[9px] font-bold rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 shrink-0">
                                Đang làm việc (Đã check-in)
                              </span>
                            )}
                          </label>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {reqType === "extension" && (
            <div className="space-y-2 border border-[#7c4831]/10 rounded-2xl p-3 bg-[#FAF9F6]/50">
              <label className="text-[10px] font-bold text-[#7c4831] uppercase tracking-wider block">
                Thời gian kéo ca
              </label>
              
              {/* Quick preset buttons */}
              {(() => {
                const myShift = (officialSchedulesList || []).find((s: any) => s.id === targetShiftId);
                const collShift = (officialSchedulesList || []).find((s: any) => s.id === swapWithShiftId);
                const refShift = myShift || collShift;
                let halfShiftMins = 150; // default 2.5h (150p)
                if (refShift) {
                  const [sh, sm] = (refShift.startTime || "00:00").split(":").map(Number);
                  let [eh, em] = (refShift.endTime || "00:00").split(":").map(Number);
                  if (eh < sh) eh += 24;
                  const totalMins = (eh * 60 + em) - (sh * 60 + sm);
                  if (totalMins > 0) {
                    halfShiftMins = Math.round(totalMins / 2);
                  }
                }

                return (
                  <div className="flex flex-wrap gap-1.5 pb-1">
                    <button
                      type="button"
                      onClick={() => setExtensionDurationMinutes("30")}
                      className={`px-2.5 py-1 text-xs rounded-lg font-bold border transition-all ${
                        extensionDurationMinutes === "30"
                          ? "bg-[#7c4831] text-white border-[#7c4831]"
                          : "bg-white text-[#7c4831] border-[#7c4831]/20 hover:bg-[#7c4831]/10"
                      }`}
                    >
                      30 phút (0.5h)
                    </button>
                    <button
                      type="button"
                      onClick={() => setExtensionDurationMinutes("60")}
                      className={`px-2.5 py-1 text-xs rounded-lg font-bold border transition-all ${
                        extensionDurationMinutes === "60"
                          ? "bg-[#7c4831] text-white border-[#7c4831]"
                          : "bg-white text-[#7c4831] border-[#7c4831]/20 hover:bg-[#7c4831]/10"
                      }`}
                    >
                      1 giờ (1.0h)
                    </button>
                    <button
                      type="button"
                      onClick={() => setExtensionDurationMinutes("90")}
                      className={`px-2.5 py-1 text-xs rounded-lg font-bold border transition-all ${
                        extensionDurationMinutes === "90"
                          ? "bg-[#7c4831] text-white border-[#7c4831]"
                          : "bg-white text-[#7c4831] border-[#7c4831]/20 hover:bg-[#7c4831]/10"
                      }`}
                    >
                      1.5 giờ (1.5h)
                    </button>
                    <button
                      type="button"
                      onClick={() => setExtensionDurationMinutes("120")}
                      className={`px-2.5 py-1 text-xs rounded-lg font-bold border transition-all ${
                        extensionDurationMinutes === "120"
                          ? "bg-[#7c4831] text-white border-[#7c4831]"
                          : "bg-white text-[#7c4831] border-[#7c4831]/20 hover:bg-[#7c4831]/10"
                      }`}
                    >
                      2 giờ (2.0h)
                    </button>
                    <button
                      type="button"
                      onClick={() => setExtensionDurationMinutes(String(halfShiftMins))}
                      className={`px-2.5 py-1 text-xs rounded-lg font-bold border transition-all ${
                        extensionDurationMinutes === String(halfShiftMins)
                          ? "bg-[#7c4831] text-white border-[#7c4831]"
                          : "bg-white text-[#7c4831] border-[#7c4831]/20 hover:bg-[#7c4831]/10"
                      }`}
                    >
                      ⏱ Nửa ca ({halfShiftMins}p - {(halfShiftMins / 60).toFixed(1)}h)
                    </button>
                  </div>
                );
              })()}

              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max="480"
                  placeholder="Nhập số phút kéo ca (ví dụ: 150)..."
                  required
                  value={extensionDurationMinutes}
                  onChange={e => setExtensionDurationMinutes(e.target.value)}
                  className="input w-full text-sm font-semibold pr-16"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">
                  phút
                </span>
              </div>

              {extensionDurationMinutes && Number(extensionDurationMinutes) > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200/80 text-xs space-y-1">
                  <div className="flex justify-between font-bold text-[#7c4831]">
                    <span>Thời gian kéo ca:</span>
                    <span>
                      {extensionDurationMinutes} phút (~{(Math.round((Number(extensionDurationMinutes) / 60) * 10) / 10).toFixed(1)} giờ)
                    </span>
                  </div>
                  <div className="flex justify-between text-gray-700">
                    <span>Lương tạm tính (Số giờ × Lương ca):</span>
                    <span className="font-mono font-bold text-emerald-700">
                      {Math.round((Math.round((Number(extensionDurationMinutes) / 60) * 10) / 10) * (activeStaff?.hourlyWage || 25000)).toLocaleString("vi-VN")}đ
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          <textarea
            placeholder="Lý do chi tiết gửi Ban Quản Trị..."
            required
            value={reqDetails}
            onChange={e => setReqDetails(e.target.value)}
            className="input w-full text-sm resize-none font-semibold"
            rows={2}
            id="req-detail"
          />
          <button type="submit" className="btn btn-primary w-full py-2.5 text-xs flex items-center justify-center gap-1.5 font-bold" id="req-send">
            <Send size={11} /> Gửi đơn yêu cầu
          </button>
        </form>

        {/* Incoming requests (sent to active staff) */}
        <div className="card space-y-3.5 border-2 border-[#7c4831]/20">
          <div className="flex justify-between items-center">
            <h4 className="text-[10px] font-bold text-[#7c4831] uppercase tracking-wider flex items-center gap-1.5">
              📥 Đơn đồng nghiệp gửi tới bạn ({incomingReqs.length})
            </h4>
            {incomingReqs.some((r: any) => r.status === "pending") && (
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" title="Có đơn chờ phản hồi" />
            )}
          </div>
          {incomingReqs.length === 0 ? (
            <p className="text-xs text-[#4B3621]/60 font-semibold italic">Không có đơn yêu cầu nào gửi tới bạn.</p>
          ) : incomingReqs.map((r: any) => (
            <div key={r.id} className="p-3.5 rounded-2xl bg-[#FAF9F6] border border-[#7c4831]/15 text-xs space-y-2 shadow-sm">
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <span className={`pill ${r.type === "extension" ? "pill-amber" : "pill-blue"}`}>
                    {r.type === "extension" ? "Kéo ca" : "Đổi ca"}
                  </span>
                  <span className="text-[10px] font-bold text-gray-500">Từ: <strong className="text-[#7c4831]">{r.staffName}</strong></span>
                </div>
                <span className={`pill ${r.status === "approved" ? "pill-green" : r.status === "rejected" ? "pill-red" : "pill-amber"} text-[8px]`}>
                  {r.status === "approved" ? "Đã duyệt" : r.status === "rejected" ? "Từ chối" : "Chờ bạn duyệt"}
                </span>
              </div>
              <p className="text-[#4B3621] font-semibold">{r.date} — {r.details}</p>
              
              {/* Action buttons for target staff when status is pending */}
              {r.status === "pending" && (
                <div className="flex justify-end gap-2 pt-2 border-t border-[#7c4831]/10">
                  {r.type === "extension" ? (
                    <>
                      <button 
                        onClick={() => handleExtensionAction(r.id, "reject")}
                        className="px-3 py-1.5 text-[10px] font-bold text-red-600 bg-red-50 rounded-lg border border-red-200 hover:bg-red-100 transition-colors"
                      >
                        Từ chối kéo ca
                      </button>
                      <button 
                        onClick={() => handleExtensionAction(r.id, "accept")}
                        className="px-3 py-1.5 text-[10px] font-bold text-green-700 bg-green-50 rounded-lg border border-green-200 hover:bg-green-100 transition-colors"
                      >
                        Đồng ý kéo ca
                      </button>
                    </>
                  ) : (
                    <>
                      <button 
                        onClick={() => handleSwapAction(r.id, "reject")}
                        className="px-3 py-1.5 text-[10px] font-bold text-red-600 bg-red-50 rounded-lg border border-red-200 hover:bg-red-100 transition-colors"
                      >
                        Từ chối
                      </button>
                      <button 
                        onClick={() => handleSwapAction(r.id, "accept")}
                        className="px-3 py-1.5 text-[10px] font-bold text-green-700 bg-green-50 rounded-lg border border-green-200 hover:bg-green-100 transition-colors shadow-sm"
                      >
                        Duyệt đơn đổi ca
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Outgoing requests */}
        <div className="card space-y-3.5">
          <h4 className="text-[10px] font-bold text-[#7c4831] uppercase tracking-wider">📤 Đơn bạn đã gửi ({outgoingReqs.length})</h4>
          {outgoingReqs.length === 0 ? (
            <p className="text-xs text-[#4B3621]/60 font-semibold italic">Chưa gửi đơn yêu cầu nào.</p>
          ) : outgoingReqs.map((r: any) => (
            <div key={r.id} className="p-3.5 rounded-2xl bg-[#FAF9F6] border border-[#7c4831]/5 text-xs space-y-1.5 shadow-sm">
              <div className="flex justify-between items-center">
                <span className={`pill ${r.type === "leave" ? "pill-violet" : r.type === "extension" ? "pill-amber" : "pill-blue"}`}>
                  {r.type === "leave" ? "Nghỉ phép" : r.type === "extension" ? "Kéo ca" : "Đổi ca"}
                </span>
                <span className={`pill ${r.status === "approved" ? "pill-green" : r.status === "rejected" ? "pill-red" : "pill-amber"} text-[8px]`}>
                  {r.status === "approved" ? "Đã duyệt" : r.status === "rejected" ? "Từ chối" : (r.type === "swap" ? `Chờ ${r.swapWithStaffName || "đồng nghiệp"} duyệt` : "Đang chờ")}
                </span>
              </div>
              <p className="text-[#4B3621] font-semibold mt-1">{r.date} — {r.details}</p>
              {r.swapWithStaffName && (
                <p className="text-[10px] text-gray-500">Đồng nghiệp liên quan: <strong className="text-[#7c4831]">{r.swapWithStaffName}</strong></p>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  // === LOGS ===
  const LogsView = () => {
    const myLogs = logs?.filter((l: any) => activeStaff && l.staffName === activeStaff.name) || [];

    const getLatePenaltyAmount = (lateMin: number) => {
      const startMins = parseInt(latePenaltyStartMinutes) || 10;
      const baseAmt = parseFloat(latePenaltyBaseAmount) || 50000;
      const intervalMins = parseInt(latePenaltyIntervalMinutes) || 10;
      const multiplier = parseFloat(latePenaltyMultiplier) || 2;
      const maxAmt = parseFloat(latePenaltyMaxAmount) || 500000;

      if (lateMin < startMins) return 0;
      const intervals = Math.floor((lateMin - startMins) / intervalMins);
      const multiplierFactor = Math.pow(multiplier, intervals);
      const calculatedPenalty = baseAmt * multiplierFactor;
      if (maxAmt > 0 && calculatedPenalty > maxAmt) return maxAmt;
      return calculatedPenalty;
    };

    // 1. Thưởng/phạt thủ công được lọc theo ngày
    const myManualAdjustments = adjustmentsList
      .filter(
        (item: any) =>
          activeStaff &&
          ((item.EmployeeId && item.EmployeeId === activeStaff.id) ||
            (item.EmployeeName && item.EmployeeName === activeStaff.name) ||
            (item.EmployeeId && item.EmployeeId === activeStaff.name))
      )
      .filter((item: any) => {
        if (!item.Date) return true;
        if (payrollFromDate && item.Date < payrollFromDate) return false;
        if (payrollToDate && item.Date > payrollToDate) return false;
        return true;
      });

    // 2. Tính toán các ca đi trễ tự động từ lịch sử check-in trong khoảng ngày
    const myAutoLatePenalties = (officialSchedulesList || [])
      .filter((s: any) => activeStaff && isMyShift(s) && s.checkInTime)
      .filter((s: any) => {
        if (payrollFromDate && s.date < payrollFromDate) return false;
        if (payrollToDate && s.date > payrollToDate) return false;
        const autoKey = `${s.userId}_${s.date}_${s.startTime}_penalty`;
        const autoRef = `LATE_${s.userId}_${s.date}_${s.startTime}`;
        const hasOverride = (adjustmentsList || []).some((a: any) => 
          (a.IsAutoOverride && (a.OverrideKey === autoKey || a.AutoKey === autoKey || a.AutoRef === autoRef)) ||
          (a.OverrideKey === autoKey) ||
          (a.AutoKey === autoKey) ||
          (a.AutoRef === autoRef)
        );
        return !hasOverride;
      })
      .map((s: any) => {
        const startParts = s.startTime.split(":");
        const realParts = s.checkInTime.split(":");
        const startMin = parseInt(startParts[0]) * 60 + parseInt(startParts[1]);
        const realMin = parseInt(realParts[0]) * 60 + parseInt(realParts[1]);
        let lateMin = 0;
        if (realMin > startMin) {
          lateMin = realMin - startMin;
        } else if (startMin - realMin > 720) {
          lateMin = (realMin + 1440) - startMin;
        }
        const amount = getLatePenaltyAmount(lateMin);
        return {
          Date: s.date,
          Type: "penalty",
          Amount: amount,
          Note: `Đi muộn ${lateMin} phút (Ca ${s.startTime} - ${s.endTime})${((parseFloat(latePenaltyMaxAmount) || 500000) > 0 && (parseFloat(latePenaltyBaseAmount) || 50000) * Math.pow(parseFloat(latePenaltyMultiplier) || 2, Math.floor((lateMin - (parseInt(latePenaltyStartMinutes) || 10)) / (parseInt(latePenaltyIntervalMinutes) || 10))) > (parseFloat(latePenaltyMaxAmount) || 500000)) ? ' [Đã giới hạn mức phạt tối đa]' : ''}`,
          IsAuto: true
        };
      })
      .filter((item: any) => item.Amount > 0);

    // 3. Tính toán các ca đi làm ngày lễ tự động (Thưởng lễ hệ số & flat bonus) trong khoảng ngày
    const myAutoHolidayBonuses = (officialSchedulesList || [])
      .filter((s: any) => activeStaff && isMyShift(s) && s.clockedOut)
      .filter((s: any) => {
        if (payrollFromDate && s.date < payrollFromDate) return false;
        if (payrollToDate && s.date > payrollToDate) return false;
        return true;
      })
      .map((s: any) => {
        const matchedHoliday = detailedHolidaysList.find((h: any) => h.Date === s.date);
        if (matchedHoliday) {
          const mult = matchedHoliday.Multiplier > 0 ? matchedHoliday.Multiplier : 2.0;
          const flat = matchedHoliday.FlatBonus || 0;
          if (mult > 1.0 || flat > 0) {
            const hourlyWage = activeStaff.hourlyWage || 25000;
            const [sh, sm] = s.startTime.split(":").map(Number);
            let [eh, em] = s.endTime.split(":").map(Number);
            if (eh < sh) eh += 24;

            let actualHours = 0;
            if (s.checkInTime && s.checkOutTime) {
              const [ciH, ciM] = s.checkInTime.split(":").map(Number);
              let [coH, coM] = s.checkOutTime.split(":").map(Number);
              const schedStartMins = sh * 60 + sm;
              const schedEndMins = eh * 60 + em;
              const checkInMins = ciH * 60 + ciM;
              let checkOutMins = coH * 60 + coM;
              if (checkOutMins < checkInMins) {
                checkOutMins += 1440;
              }
              const effectiveInMins = checkInMins < schedStartMins ? schedStartMins : checkInMins;
              const limitOutMins = checkOutMins > schedEndMins ? schedEndMins : checkOutMins;
              const rawH = (limitOutMins - effectiveInMins) / 60;
              actualHours = rawH > 0 ? Math.round(rawH * 10) / 10 : 0;
            } else {
              const rawH = (eh * 60 + em - (sh * 60 + sm)) / 60;
              actualHours = rawH > 0 ? Math.round(rawH * 10) / 10 : 0;
            }

            const extraMultSalary = Math.round(actualHours * hourlyWage * (mult - 1));
            const totalHolidayBonus = extraMultSalary + flat;

            if (totalHolidayBonus > 0) {
              return {
                Date: s.date,
                Type: "bonus",
                Amount: totalHolidayBonus,
                Note: `Đi làm ngày lễ ${matchedHoliday.Note} (Hệ số x${mult}${flat > 0 ? ` + ${flat.toLocaleString()}đ` : ''})`,
                IsAuto: true
              };
            }
          }
        }
        return null;
      })
      .filter((item: any) => item !== null);

    // Hợp nhất các danh sách thưởng/phạt
    const myAdjustments = [
      ...myManualAdjustments,
      ...myAutoLatePenalties,
      ...myAutoHolidayBonuses
    ].sort((a: any, b: any) => (b.Date || "").localeCompare(a.Date || ""));

    const totalBonus = myAdjustments
      .filter((item: any) => item.Type === "bonus")
      .reduce((sum: number, item: any) => sum + (item.Amount || (item.Quantity * item.AmountPerUnit) || 0), 0);

    const totalPenalty = myAdjustments
      .filter((item: any) => item.Type === "penalty")
      .reduce((sum: number, item: any) => sum + (item.Amount || (item.Quantity * item.AmountPerUnit) || 0), 0);

    const totalAdvance = myAdjustments
      .filter((item: any) => item.Type === "advance")
      .reduce((sum: number, item: any) => sum + (item.Amount || (item.Quantity * item.AmountPerUnit) || 0), 0);

    // 4. Tính toán ca làm việc và LƯƠNG LÀM THEO GIỜ trong khoảng ngày
    const defaultHourlyWage = activeStaff?.hourlyWage || 25000;
    const currentWage = getStaffHourlyWageForDateClient(activeStaff?.id, new Date().toISOString().split("T")[0], defaultHourlyWage);
    const secAllowance = Number(securityAllowancePerHour || 2000);
    const nightAllowance = Number(nightAllowancePerHour || 5000);
    const myCompletedShifts = (officialSchedulesList || [])
      .filter((s: any) => activeStaff && (s.userId === activeStaff.id || (s.staffPhone && (s.staffPhone === activeStaff.phone || s.staffPhone === activeStaff.phoneNumber))))
      .filter((s: any) => {
        if (payrollFromDate && s.date < payrollFromDate) return false;
        if (payrollToDate && s.date > payrollToDate) return false;
        return true;
      })
      .filter((s: any) => s.clockedOut || (s.checkInTime && s.checkOutTime))
      .map((s: any) => {
        const [sh, sm] = (s.startTime || "00:00").split(":").map(Number);
        let [eh, em] = (s.endTime || "00:00").split(":").map(Number);
        if (eh < sh) eh += 24;

        let actualHours = 0;
        if (s.checkInTime && s.checkOutTime) {
          const [ciH, ciM] = s.checkInTime.split(":").map(Number);
          let [coH, coM] = s.checkOutTime.split(":").map(Number);
          const schedStartMins = sh * 60 + sm;
          const schedEndMins = eh * 60 + em;
          const checkInMins = ciH * 60 + ciM;
          let checkOutMins = coH * 60 + coM;
          if (checkOutMins < checkInMins) {
            checkOutMins += 1440;
          }
          const effectiveInMins = checkInMins < schedStartMins ? schedStartMins : checkInMins;
          const limitOutMins = checkOutMins > schedEndMins ? schedEndMins : checkOutMins;
          const rawH = (limitOutMins - effectiveInMins) / 60;
          actualHours = rawH > 0 ? Math.round(rawH * 10) / 10 : 0;
        } else {
          const rawH = (eh * 60 + em - (sh * 60 + sm)) / 60;
          actualHours = rawH > 0 ? Math.round(rawH * 10) / 10 : 0;
        }

        const shiftBaseWage = getStaffHourlyWageForDateClient(activeStaff?.id, s.date, defaultHourlyWage);
        const secPay = s.isSecurity ? Math.round(actualHours * secAllowance) : 0;
        const nightPay = s.isNightShift ? Math.round(actualHours * nightAllowance) : 0;
        const shiftAllowance = secPay + nightPay;
        const basePay = Math.round(actualHours * shiftBaseWage);
        const shiftPay = basePay + shiftAllowance;
        return {
          ...s,
          actualHours,
          shiftBaseWage,
          secPay,
          nightPay,
          shiftAllowance,
          basePay,
          shiftPay
        };
      })
      .sort((a: any, b: any) => (b.date || "").localeCompare(a.date || ""));

    // Bổ sung các ca kéo ca (làm thêm) từ backend nếu có
    const backendExtensions = (backendStaffPayroll?.details || [])
      .filter((d: any) => d.isExtension)
      .map((d: any) => {
        const extDate = d.date || (d.checkIn ? d.checkIn.split(" ")[0] : "");
        const extBaseWage = getStaffHourlyWageForDateClient(activeStaff?.id, extDate, defaultHourlyWage);
        return {
          id: d.attId,
          date: extDate,
          startTime: "Kéo ca",
          endTime: d.checkOut || "Làm thêm",
          actualHours: d.hours,
          shiftBaseWage: extBaseWage,
          secPay: 0,
          nightPay: 0,
          shiftAllowance: 0,
          basePay: d.extensionAmount || Math.round(d.hours * extBaseWage),
          shiftPay: d.extensionAmount || Math.round(d.hours * extBaseWage),
          isExtension: true,
          note: d.note,
          requesterName: d.requesterName
        };
      });

    const allCompletedShifts = [...myCompletedShifts, ...backendExtensions].sort((a: any, b: any) => (b.date || "").localeCompare(a.date || ""));

    const clientWorkedHours = Math.round(allCompletedShifts.reduce((sum: number, s: any) => sum + s.actualHours, 0) * 10) / 10;
    const clientBaseSalary = allCompletedShifts.reduce((sum: number, s: any) => sum + (s.basePay !== undefined ? s.basePay : s.shiftPay), 0);
    const clientShiftAllowance = allCompletedShifts.reduce((sum: number, s: any) => sum + (s.shiftAllowance || 0), 0);
    const clientSecurityAllowance = allCompletedShifts.reduce((sum: number, s: any) => sum + (s.secPay || 0), 0);
    const clientNightAllowance = allCompletedShifts.reduce((sum: number, s: any) => sum + (s.nightPay || 0), 0);

    // Sử dụng số liệu từ backend payroll nếu có, nếu chưa tải xong thì dùng client
    const totalWorkedHours = backendStaffPayroll?.totalWorkedHours !== undefined ? backendStaffPayroll.totalWorkedHours : clientWorkedHours;
    const baseSalary = backendStaffPayroll?.baseSalary !== undefined ? backendStaffPayroll.baseSalary : clientBaseSalary;
    const totalShiftAllowance = backendStaffPayroll?.totalShiftAllowance !== undefined ? backendStaffPayroll.totalShiftAllowance : clientShiftAllowance;
    const totalSecurityAllowance = backendStaffPayroll?.totalSecurityAllowance !== undefined ? backendStaffPayroll.totalSecurityAllowance : clientSecurityAllowance;
    const totalNightAllowance = backendStaffPayroll?.totalNightAllowance !== undefined ? backendStaffPayroll.totalNightAllowance : clientNightAllowance;

    // LƯƠNG THỰC NHẬN = Lương cơ bản + Phụ cấp ca + Tổng thưởng - Tổng phạt - Tạm ứng
    const finalNetSalary = baseSalary + totalShiftAllowance + totalBonus - totalPenalty - totalAdvance;

    const dNow = new Date();
    const curYear = dNow.getFullYear();
    const curMonth = String(dNow.getMonth() + 1).padStart(2, '0');
    const curLastDay = String(new Date(curYear, dNow.getMonth() + 1, 0).getDate()).padStart(2, '0');
    const isThisMonthActive = payrollFromDate === `${curYear}-${curMonth}-01` && payrollToDate === `${curYear}-${curMonth}-${curLastDay}`;
    const isAllTimeActive = !payrollFromDate && !payrollToDate;

    return (
      <div className="space-y-4 pb-28 anim-fadeUp">
        {/* Main Card: Bảng Lương & Thưởng Phạt */}
        <div className="card space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-base font-bold text-[#7c4831] uppercase flex items-center gap-1.5 font-sans">
              <Award size={18} className="text-[#7c4831]" /> Thu Nhập & Thưởng Phạt
            </h3>
            <span className="text-[10px] font-bold text-[#7c4831]/80 bg-[#7c4831]/10 px-2.5 py-1 rounded-full font-mono">
              {Number(currentWage).toLocaleString("vi-VN")}đ/giờ
            </span>
          </div>

          {/* Bộ lọc khoảng ngày */}
          <div className="bg-[#FAF9F6] p-3 rounded-2xl border border-[#7c4831]/10 space-y-2.5 font-sans">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase text-[#7c4831] flex items-center gap-1.5 tracking-wider">
                <Calendar size={13} className="text-[#7c4831]" /> Khoảng ngày xem lương
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={setPayrollThisMonth}
                  className={`px-2 py-0.5 rounded-lg text-[9px] font-bold transition-all cursor-pointer ${
                    isThisMonthActive ? "bg-[#7c4831] text-white shadow-xs" : "bg-white border border-[#7c4831]/20 text-[#7c4831] hover:bg-[#7c4831]/5"
                  }`}
                >
                  Tháng này
                </button>
                <button
                  type="button"
                  onClick={setPayrollLastMonth}
                  className="px-2 py-0.5 rounded-lg text-[9px] font-bold bg-white border border-[#7c4831]/20 text-[#7c4831] hover:bg-[#7c4831]/5 transition-all cursor-pointer"
                >
                  Tháng trước
                </button>
                <button
                  type="button"
                  onClick={setPayrollAllTime}
                  className={`px-2 py-0.5 rounded-lg text-[9px] font-bold transition-all cursor-pointer ${
                    isAllTimeActive ? "bg-[#7c4831] text-white shadow-xs" : "bg-white border border-[#7c4831]/20 text-[#7c4831] hover:bg-[#7c4831]/5"
                  }`}
                >
                  Tất cả
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[9px] font-bold uppercase text-[#7c4831]/80 block">Từ ngày</label>
                <input
                  type="date"
                  value={payrollFromDate}
                  onChange={e => setPayrollFromDate(e.target.value)}
                  className="input w-full text-xs font-semibold py-1.5 px-2.5 bg-white border border-[#7c4831]/20 rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[9px] font-bold uppercase text-[#7c4831]/80 block">Đến ngày</label>
                <input
                  type="date"
                  value={payrollToDate}
                  onChange={e => setPayrollToDate(e.target.value)}
                  className="input w-full text-xs font-semibold py-1.5 px-2.5 bg-white border border-[#7c4831]/20 rounded-xl"
                />
              </div>
            </div>
          </div>

          {/* Banner nổi bật: LƯƠNG THỰC NHẬN */}
          <div
            style={{ background: "linear-gradient(135deg, #7c4831 0%, #452112 100%)" }}
            className="p-4 rounded-2xl text-white shadow-md flex justify-between items-center relative overflow-hidden bg-[#7c4831]"
          >
            <div className="space-y-1 max-w-[68%]">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-200 block">
                Lương Thực Nhận (Net Pay)
              </span>
              <p className="text-xl sm:text-2xl font-black font-mono tracking-tight text-white drop-shadow-xs break-words">
                {finalNetSalary >= 0 ? "+" : ""}{finalNetSalary.toLocaleString("vi-VN")}đ
              </p>
              <p className="text-[9px] text-white/90 font-medium leading-tight">
                = Lương cơ bản ({baseSalary.toLocaleString("vi-VN")}đ) + Phụ cấp ca ({totalShiftAllowance.toLocaleString("vi-VN")}đ) + Thưởng ({totalBonus.toLocaleString("vi-VN")}đ) - Phạt ({totalPenalty.toLocaleString("vi-VN")}đ) - Tạm ứng ({totalAdvance.toLocaleString("vi-VN")}đ)
              </p>
            </div>
            <div
              style={{ background: "rgba(255, 255, 255, 0.16)" }}
              className="text-right backdrop-blur-xs px-3 py-2 rounded-xl border border-white/20 shrink-0 ml-2"
            >
              <span className="text-[8.5px] uppercase font-extrabold text-amber-200 block">Tổng công</span>
              <span className="text-base font-black font-mono text-white">{totalWorkedHours}h</span>
              <span className="text-[8px] text-white/80 block mt-0.5">{myCompletedShifts.length} ca làm</span>
            </div>
          </div>

          {/* 5 Cards chi tiết thành phần: Lương cơ bản, Phụ cấp ca, Thưởng, Phạt, Tạm ứng */}
          <div className="grid grid-cols-2 gap-2.5 font-sans">
            {/* 1. Lương cơ bản */}
            <div className="p-3 bg-blue-50/90 border border-blue-200/80 rounded-2xl flex flex-col justify-between shadow-2xs">
              <div className="flex justify-between items-center mb-1">
                <span className="text-[9.5px] font-black uppercase text-blue-900 tracking-wider">Lương cơ bản</span>
                <span className="p-1 rounded-lg bg-blue-100 text-blue-700">
                  <Clock size={13} />
                </span>
              </div>
              <p className="text-sm sm:text-base font-black text-blue-700 font-mono tracking-tight whitespace-nowrap">
                +{baseSalary.toLocaleString("vi-VN")}đ
              </p>
              <span className="text-[9px] text-blue-600/80 font-bold mt-0.5">
                {totalWorkedHours}h làm việc
              </span>
            </div>

            {/* 2. Phụ cấp ca (Đêm & BV) */}
            <div className="p-3 bg-purple-50/90 border border-purple-200/80 rounded-2xl flex flex-col justify-between shadow-2xs">
              <div className="flex justify-between items-center mb-1">
                <span className="text-[9.5px] font-black uppercase text-purple-900 tracking-wider">Phụ cấp ca</span>
                <span className="p-1 rounded-lg bg-purple-100 text-purple-700">
                  <Award size={13} />
                </span>
              </div>
              <p className="text-sm sm:text-base font-black text-purple-700 font-mono tracking-tight whitespace-nowrap">
                +{totalShiftAllowance.toLocaleString("vi-VN")}đ
              </p>
              <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                {totalSecurityAllowance > 0 && (
                  <span className="text-[8.5px] bg-blue-100 text-blue-900 font-bold px-1 rounded">
                    🛡️ +{totalSecurityAllowance.toLocaleString("vi-VN")}đ
                  </span>
                )}
                {totalNightAllowance > 0 && (
                  <span className="text-[8.5px] bg-purple-100 text-purple-900 font-bold px-1 rounded">
                    🌙 +{totalNightAllowance.toLocaleString("vi-VN")}đ
                  </span>
                )}
                {totalShiftAllowance === 0 && (
                  <span className="text-[9px] text-purple-600/80 font-medium">Ca chuẩn</span>
                )}
              </div>
            </div>

            {/* 3. Tổng thưởng */}
            <div className="p-3 bg-emerald-50/90 border border-emerald-200/80 rounded-2xl flex flex-col justify-between shadow-2xs">
              <div className="flex justify-between items-center mb-1">
                <span className="text-[9.5px] font-black uppercase text-emerald-900 tracking-wider">Tổng thưởng</span>
                <span className="p-1 rounded-lg bg-emerald-100 text-emerald-700">
                  <Award size={13} />
                </span>
              </div>
              <p className="text-sm sm:text-base font-black text-emerald-600 font-mono tracking-tight whitespace-nowrap">
                +{totalBonus.toLocaleString("vi-VN")}đ
              </p>
              <span className="text-[9px] text-emerald-600/80 font-bold mt-0.5">
                {myAdjustments.filter((a: any) => a.Type === "bonus").length} khoản thưởng
              </span>
            </div>

            {/* 4. Tổng phạt */}
            <div className="p-3 bg-red-50/90 border border-red-200/80 rounded-2xl flex flex-col justify-between shadow-2xs">
              <div className="flex justify-between items-center mb-1">
                <span className="text-[9.5px] font-black uppercase text-red-900 tracking-wider">Tổng phạt</span>
                <span className="p-1 rounded-lg bg-red-100 text-red-700">
                  <AlertTriangle size={13} />
                </span>
              </div>
              <p className="text-sm sm:text-base font-black text-red-600 font-mono tracking-tight whitespace-nowrap">
                -{totalPenalty.toLocaleString("vi-VN")}đ
              </p>
              <span className="text-[9px] text-red-600/80 font-bold mt-0.5">
                {myAdjustments.filter((a: any) => a.Type === "penalty").length} khoản phạt
              </span>
            </div>

            {/* 5. Tạm ứng */}
            <div className="p-3 bg-amber-50/90 border border-amber-200/80 rounded-2xl flex flex-col justify-between shadow-2xs col-span-2">
              <div className="flex justify-between items-center mb-1">
                <span className="text-[9.5px] font-black uppercase text-amber-900 tracking-wider">Tạm ứng</span>
                <span className="p-1 rounded-lg bg-amber-100 text-amber-700">
                  <FileText size={13} />
                </span>
              </div>
              <p className="text-sm sm:text-base font-black text-amber-600 font-mono tracking-tight whitespace-nowrap">
                -{totalAdvance.toLocaleString("vi-VN")}đ
              </p>
              <span className="text-[9px] text-amber-600/80 font-bold mt-0.5">
                {myAdjustments.filter((a: any) => a.Type === "advance").length} khoản ứng
              </span>
            </div>
          </div>

          {/* Sub-tabs chuyển giữa: Thưởng/Phạt và Ca làm việc */}
          <div className="border-t border-[#7c4831]/10 pt-3 space-y-2.5">
            <div className="flex gap-1.5 p-1 bg-[#FAF9F6] rounded-xl border border-[#7c4831]/10">
              <button
                type="button"
                onClick={() => setPayrollDetailTab("adjustments")}
                className={`flex-1 py-1.5 text-[10px] font-extrabold uppercase rounded-lg transition-all cursor-pointer ${
                  payrollDetailTab === "adjustments"
                    ? "bg-[#7c4831] text-white shadow-xs"
                    : "text-[#7c4831]/70 hover:text-[#7c4831]"
                }`}
              >
                Thưởng / Phạt ({myAdjustments.length})
              </button>
              <button
                type="button"
                onClick={() => setPayrollDetailTab("shifts")}
                className={`flex-1 py-1.5 text-[10px] font-extrabold uppercase rounded-lg transition-all cursor-pointer ${
                  payrollDetailTab === "shifts"
                    ? "bg-[#7c4831] text-white shadow-xs"
                    : "text-[#7c4831]/70 hover:text-[#7c4831]"
                }`}
              >
                Ca làm việc ({myCompletedShifts.length})
              </button>
            </div>

            {/* Chi tiết Thưởng & Phạt */}
            {payrollDetailTab === "adjustments" && (
              myAdjustments.length > 0 ? (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {myAdjustments.map((item: any, idx: number) => {
                    const amount = item.Amount || (item.Quantity * item.AmountPerUnit) || 0;
                    return (
                      <div key={idx} className="flex justify-between items-center bg-[#FAF9F6] border border-[#7c4831]/5 p-2 rounded-xl text-[11px] font-semibold">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[9px] font-mono text-gray-400">{item.Date || "Không rõ ngày"}</span>
                            <span className={`pill ${item.Type === "bonus" ? "pill-green" : item.Type === "advance" ? "pill-amber" : "pill-red"} border text-[7px] font-black uppercase px-1 py-0`}>
                              {item.Type === "bonus" ? "Thưởng" : item.Type === "advance" ? "Tạm ứng" : "Phạt"}
                            </span>
                          </div>
                          <p className="text-[#4B3621] text-[10px] leading-tight italic">{item.Note}</p>
                        </div>
                        <span className={`font-bold font-mono text-xs ${item.Type === "bonus" ? "text-emerald-600" : item.Type === "advance" ? "text-amber-600" : "text-red-600"}`}>
                          {item.Type === "bonus" ? "+" : "-"}{amount.toLocaleString("vi-VN")}đ
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-4 space-y-1">
                  <p className="text-[10.5px] text-gray-400 italic font-sans">Không có khoản thưởng/phạt nào trong khoảng thời gian đã chọn.</p>
                  <button
                    type="button"
                    onClick={setPayrollAllTime}
                    className="text-[10px] font-bold text-[#7c4831] underline cursor-pointer"
                  >
                    Xem tất cả thời gian
                  </button>
                </div>
              )
            )}

            {/* Chi tiết Ca làm việc */}
            {payrollDetailTab === "shifts" && (
              myCompletedShifts.length > 0 ? (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {allCompletedShifts.map((s: any, idx: number) => (
                    <div key={idx} className="flex justify-between items-center bg-[#FAF9F6] border border-[#7c4831]/5 p-2 rounded-xl text-[11px] font-semibold">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[9px] font-mono font-bold text-[#7c4831]">{s.date}</span>
                          {s.isExtension ? (
                            <span className="text-[8px] bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.5 rounded font-black">
                              ⚡ Kéo ca ({s.endTime})
                            </span>
                          ) : (
                            <span className="text-[8px] bg-[#7c4831]/10 text-[#7c4831] px-1.5 py-0.5 rounded font-bold">
                              Ca {s.startTime} - {s.endTime}
                            </span>
                          )}
                          {s.isSecurity && (
                            <span className="text-[8px] bg-blue-100 text-blue-900 border border-blue-300 px-1.5 py-0.5 rounded font-black flex items-center gap-0.5">
                              🛡️ Bảo vệ (+{secAllowance.toLocaleString("vi-VN")}đ/h)
                            </span>
                          )}
                          {s.isNightShift && (
                            <span className="text-[8px] bg-purple-100 text-purple-900 border border-purple-300 px-1.5 py-0.5 rounded font-black flex items-center gap-0.5">
                              🌙 Ca khuya (+{nightAllowance.toLocaleString("vi-VN")}đ/h)
                            </span>
                          )}
                        </div>
                        <p className="text-gray-500 text-[9.5px]">
                          {s.isExtension ? (
                            <span>Kéo ca hỗ trợ {s.requesterName || "đồng nghiệp"}{s.note ? `: ${s.note}` : ""}</span>
                          ) : (
                            <span>Vào: {s.checkInTime ? s.checkInTime.slice(0, 5) : "--:--"} • Ra: {s.checkOutTime ? s.checkOutTime.slice(0, 5) : "--:--"}</span>
                          )}
                          <span className="font-bold text-[#7c4831] ml-1">({s.actualHours}h tính lương)</span>
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-bold font-mono text-xs text-blue-700 block">
                          +{s.shiftPay.toLocaleString("vi-VN")}đ
                        </span>
                        <span className="text-[8.5px] text-gray-500 font-semibold block">
                          Lương: {(s.basePay !== undefined ? s.basePay : s.shiftPay).toLocaleString("vi-VN")}đ ({(s.shiftBaseWage || defaultHourlyWage).toLocaleString("vi-VN")}đ/h)
                          {s.shiftAllowance > 0 && ` + PC: ${s.shiftAllowance.toLocaleString("vi-VN")}đ`}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-4 space-y-1">
                  <p className="text-[10.5px] text-gray-400 italic font-sans">Không có ca làm việc nào đã hoàn thành trong khoảng thời gian này.</p>
                  <button
                    type="button"
                    onClick={setPayrollAllTime}
                    className="text-[10px] font-bold text-[#7c4831] underline cursor-pointer"
                  >
                    Xem tất cả thời gian
                  </button>
                </div>
              )
            )}
          </div>
        </div>

        {/* Activity Logs */}
        <div className="card"><h3 className="text-base font-bold text-[#7c4831] uppercase">Lịch Sử Hoạt Động Cá Nhân</h3></div>
        <div className="space-y-3">
          {myLogs.length === 0 ? (
            <div className="card text-center py-6"><p className="text-xs text-[#4B3621]/60 font-semibold italic">Chưa ghi nhận hoạt động công ca nào.</p></div>
          ) : myLogs.map((l: any) => (
            <div key={l.id} className="card p-4 border-l-4 border-l-[#7c4831]">
              <div className="flex justify-between text-[9px] font-bold mb-1.5">
                <span className="text-[#7c4831]/70 font-mono">{l.time}</span>
                <span className="pill bg-[#E0F2FE] text-[#075985] text-[8px] font-extrabold">{l.action}</span>
              </div>
              <p className="text-xs font-semibold text-[#4B3621]">{l.description}</p>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const ProfileView = () => {
    if (!activeStaff) return null;
    return (
      <div className="space-y-5 pb-28 anim-fadeUp">
        <div className="card">
          <h3 className="text-base font-bold text-[#7c4831] uppercase">Hồ Sơ Nhân Viên</h3>
        </div>

        <form onSubmit={handleSaveProfile} className="card space-y-4">
          {saved && (
            <div className="p-3 bg-[#D3ECE1] rounded-xl text-xs text-[#1B523A] flex items-center gap-1.5 font-bold shadow-sm animate-scaleIn">
              <CheckCircle size={14} /> Cập nhật hồ sơ thành công!
            </div>
          )}
          {profileError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-bold">
              {profileError}
            </div>
          )}
          <div className="space-y-1.5">
            <label className="text-[10px] text-[#7c4831] font-bold uppercase tracking-wider block">Mã số nhân viên (ID)</label>
            <input type="text" disabled value={activeStaff.id} className="input w-full text-sm opacity-60 cursor-not-allowed font-mono font-bold" />
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] text-[#7c4831] font-bold uppercase tracking-wider flex items-center justify-between">
              <span>Số điện thoại {profileEditPerms.phoneNumber ? "*" : ""}</span>
              {!profileEditPerms.phoneNumber && <span className="text-[9px] text-[#7c4831]/50 normal-case font-semibold">Chỉ quản trị viên được sửa</span>}
            </label>
            <input
              type="tel"
              required={profileEditPerms.phoneNumber}
              disabled={!profileEditPerms.phoneNumber}
              value={profileEditPerms.phoneNumber ? pPhone : (activeStaff.phone || activeStaff.phoneNumber || "Chưa cập nhật")}
              onChange={e => setPPhone(e.target.value)}
              className={`input w-full text-sm font-mono font-bold ${!profileEditPerms.phoneNumber ? "opacity-60 cursor-not-allowed" : ""}`}
              id="staff-p-phone"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] text-[#4B3621]/80 font-bold uppercase tracking-wider flex items-center justify-between">
              <span>Họ và tên {profileEditPerms.fullName ? "*" : ""}</span>
              {!profileEditPerms.fullName && <span className="text-[9px] text-[#7c4831]/50 normal-case font-semibold">Chỉ quản trị viên được sửa</span>}
            </label>
            <input
              type="text"
              required={profileEditPerms.fullName}
              disabled={!profileEditPerms.fullName}
              value={pName}
              onChange={e => setPName(e.target.value)}
              className={`input w-full text-sm font-semibold ${!profileEditPerms.fullName ? "opacity-60 cursor-not-allowed" : ""}`}
              id="staff-p-name"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] text-[#7c4831] font-bold uppercase tracking-wider block">Vai trò công việc</label>
            <input type="text" disabled value={activeStaff.role || activeStaff.roleName || "Nhân viên ca trực"} className="input w-full text-sm opacity-60 cursor-not-allowed font-semibold" />
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] text-[#7c4831] font-bold uppercase tracking-wider block">Mức lương theo giờ</label>
            <input type="text" disabled value={activeStaff.hourlyWage !== undefined && activeStaff.hourlyWage !== null ? `${Number(activeStaff.hourlyWage).toLocaleString("vi-VN")}đ/giờ` : "Đang cập nhật..."} className="input w-full text-sm opacity-60 cursor-not-allowed font-semibold font-mono" />
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] text-[#7c4831] font-bold uppercase tracking-wider block">Chi nhánh đang trực</label>
            <input type="text" disabled value={activeStaff.locationName || activeLocation?.name || "The Moods Gò Vấp"} className="input w-full text-sm opacity-60 cursor-not-allowed font-semibold" />
          </div>
          {(profileEditPerms.fullName || profileEditPerms.phoneNumber) ? (
            <button type="submit" className="btn btn-primary w-full py-3.5 text-sm font-bold" id="staff-save">Lưu hồ sơ</button>
          ) : (
            <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#7c4831]/15 text-[11px] font-semibold text-[#7c4831]/70 text-center">
              Quản trị viên đã khóa quyền tự chỉnh sửa thông tin hồ sơ. Vui lòng liên hệ quản lý nếu cần cập nhật.
            </div>
          )}
        </form>

        {/* === THAY ĐỔI MÃ PIN === */}
        <div className="card space-y-3.5 border border-[#7c4831]/15">
          <div className="flex items-center gap-2 border-b border-[#7c4831]/10 pb-2.5">
            <Lock size={16} className="text-[#7c4831]" />
            <div>
              <h4 className="text-sm font-extrabold text-[#7c4831] uppercase tracking-wide leading-none">Thay đổi mã PIN cá nhân</h4>
              <p className="text-[10px] text-[#7c4831]/60 font-semibold mt-0.5">
                Đổi mã PIN 6 chữ số dùng để đăng nhập ca trực ({activeStaff.phone || activeStaff.phoneNumber})
              </p>
            </div>
          </div>
          {profileEditPerms.pin ? (
            <form onSubmit={handleChangePin} className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-[10px] text-[#4B3621]/80 font-bold uppercase tracking-wider block">Mã PIN cũ (6 số) *</label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  required
                  placeholder="Nhập 6 số PIN cũ"
                  value={oldPin}
                  onChange={e => setOldPin(e.target.value.replace(/\D/g, ''))}
                  className="input w-full text-sm font-mono font-semibold"
                  id="staff-old-pin"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-[#4B3621]/80 font-bold uppercase tracking-wider block">Mã PIN mới (6 số) *</label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  required
                  placeholder="Nhập 6 số PIN mới"
                  value={newPin}
                  onChange={e => setNewPin(e.target.value.replace(/\D/g, ''))}
                  className="input w-full text-sm font-mono font-semibold"
                  id="staff-new-pin"
                />
              </div>
              <button type="submit" className="btn btn-primary w-full py-3 text-xs font-bold uppercase tracking-wider" id="staff-change-pin-btn">
                Cập nhật mã PIN
              </button>
            </form>
          ) : (
            <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#7c4831]/15 text-[11px] font-semibold text-[#7c4831]/70 text-center">
              Quản trị viên hiện không cho phép nhân viên tự đổi mã PIN. Vui lòng liên hệ quản lý nếu cần cấp lại PIN.
            </div>
          )}
        </div>

        {/* === NOTE CỦA QUẢN LÝ === */}
        <div className="card space-y-3 border border-[#7c4831]/15 bg-gradient-to-br from-[#FEF3C7]/60 to-[#FAF9F6]"
          style={{ boxShadow: '0 2px 12px rgba(124,72,49,0.07)' }}
        >
          <div className="flex items-center gap-2">
            <span className="text-lg">📋</span>
            <div>
              <h4 className="text-sm font-extrabold text-[#7c4831] uppercase tracking-wide leading-none">Note của Quản Lý</h4>
              <p className="text-[10px] text-[#7c4831]/60 font-semibold mt-0.5">Thông báo & nhắc nhở nội bộ từ Ban Quản Trị</p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-[#7c4831]/10 p-4 min-h-[80px]">
            {managerNote ? (
              <p className="text-sm font-semibold text-[#4B3621] leading-relaxed whitespace-pre-wrap">{managerNote}</p>
            ) : (
              <p className="text-sm text-[#4B3621]/40 italic font-medium">Chưa có ghi chú nào từ quản lý.</p>
            )}
          </div>
        </div>

        <button onClick={handleLogout} className="btn btn-ghost w-full py-3.5 text-sm flex items-center justify-center gap-1.5 font-bold text-rose-700 hover:bg-rose-50" id="staff-logout-btn">
          <LogOut size={14} /> Đăng xuất tài khoản
        </button>
      </div>
    );
  };

  const navTabs = [
    { key: "scan", icon: ScanLine, label: "Quét QR" },
    { key: "attend", icon: Clock, label: "Chấm công" },
    { key: "schedule", icon: Calendar, label: "Lịch ca" },
    { key: "requests", icon: ArrowLeftRight, label: "Yêu cầu" },
    { key: "logs", icon: Activity, label: "Nhật ký" },
    { key: "profile", icon: User, label: "Hồ sơ" },
  ];

  const Content = () => {
    if (locked) return LockView();
    if (!activeStaff) return AuthView();
    switch (tab) {
      case "attend": return AttendView();
      case "schedule": return SchedView();
      case "requests": return ReqView();
      case "logs": return LogsView();
      case "profile": return ProfileView();
      default: return ScanView();
    }
  };

  if (isAuthChecking) {
    return null;
  }

  return (
    <div className="h-[100dvh] w-screen overflow-hidden text-[#4B3621] flex flex-col antialiased">
      <div className="flex-grow max-w-md w-full mx-auto flex flex-col relative border-x border-[#7c4831]/10 shadow-sm h-[100dvh] max-h-[100dvh] overflow-hidden">

        {/* Header PWA */}
        <header className="bg-[#F4EADF] px-4 py-4 shrink-0 flex justify-between items-center sticky top-0 z-30 shadow-sm">
          <div className="flex items-center gap-2">
            {!activeStaff && (
              <Link href="/" className="w-7 h-7 rounded-full bg-white border border-[#7c4831]/10 flex items-center justify-center hover:scale-95 transition-transform mr-1" id="staff-back-btn">
                <ArrowLeft size={12} className="text-[#7c4831]" />
              </Link>
            )}
            <span className="w-8 h-8 rounded-full bg-[#7c4831] flex items-center justify-center text-white text-xs font-bold font-mono">
              TM
            </span>
            <div>
              <span className="font-extrabold text-[13px] uppercase tracking-wider text-[#7c4831] block leading-none">{activeBrand ? activeBrand.name.split(" - ")[0] : "Staff"}</span>
              <span className="text-[7.5px] font-bold text-[#7c4831]/60 uppercase tracking-widest leading-none mt-1 block">
                📍 {activeStaff?.locationName || activeLocation?.name || "The Moods Gò Vấp"}
              </span>
            </div>
          </div>
          {activeStaff && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowNotifications(true)}
                className="text-[#7c4831] hover:text-[#7A2F1E] transition-colors p-1 bg-white rounded-full border border-[#7c4831]/10 shadow-xs relative"
                title="Thông báo"
              >
                <Bell size={15} />
                {(notifications?.filter((n: any) => !n.isRead).length || 0) > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[7px] font-bold rounded-full w-3.5 h-3.5 flex items-center justify-center animate-pulse">
                    {notifications.filter((n: any) => !n.isRead).length}
                  </span>
                )}
              </button>
              <span className="text-[11px] font-extrabold text-[#7c4831] tracking-wide">{activeStaff.name}</span>
              <button onClick={handleLogout} className="text-[#7c4831] hover:text-[#7A2F1E] transition-colors p-1 bg-white rounded-full border border-[#7c4831]/10 shadow-xs" id="staff-logout"><LogOut size={15} /></button>
            </div>
          )}
        </header>

        {toastMessage && (
          <div className="absolute top-16 left-4 right-4 z-55 animate-fadeIn pointer-events-none">
            <div className={`p-3 rounded-xl shadow-lg border text-xs font-bold flex items-center gap-2 pointer-events-auto bg-white ${toastType === "success" ? "border-emerald-200 text-emerald-800 bg-emerald-50/95" :
              toastType === "warning" ? "border-amber-200 text-amber-800 bg-amber-50/95" :
                "border-blue-200 text-blue-800 bg-blue-50/95"
              }`}>
              {toastType === "success" && <CheckCircle size={16} className="text-emerald-600 shrink-0" />}
              {toastType === "warning" && <AlertTriangle size={16} className="text-amber-600 shrink-0" />}
              {toastType === "info" && <Clock size={16} className="text-blue-600 shrink-0" />}
              <span className="flex-1">{toastMessage}</span>
            </div>
          </div>
        )}

        <main className="flex-grow min-w-0 p-4 overflow-x-hidden overflow-y-auto overscroll-y-contain relative">
          <PullToRefresh>
            {Content()}
          </PullToRefresh>
        </main>

        {activeStaff && !locked && !isKeyboardOpen && (
          <nav className="absolute bottom-3 left-3 right-3 glass-nav rounded-2xl py-2 px-1 grid grid-cols-6 gap-0.5 z-30 animate-scaleIn">
            {navTabs.map(({ key, icon: Icon, label }) => (
              <button
                key={key}
                onClick={() => handleTabChange(key as any)}
                className={`flex flex-col items-center justify-center py-2 rounded-xl transition-all ${tab === key ? "bg-[#7c4831] text-white shadow-sm" : "text-[#7c4831] hover:bg-[#7c4831]/5 font-semibold"}`}
                id={`staff-tab-${key}`}
              >
                <Icon size={16} />
                <span className="text-[10px] font-bold mt-1">{label}</span>
              </button>
            ))}
          </nav>
        )}

        {/* Notification Drawer Modal */}
        {showNotifications && (
          <div className="fixed inset-0 bg-[#4B3621]/45 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
            <div className="bg-white rounded-3xl p-5 w-full max-w-sm border border-gray-150 shadow-xl space-y-4 animate-scaleIn text-[#4B3621] flex flex-col max-h-[80vh]">
              <div className="flex justify-between items-center border-b border-gray-100 pb-2.5 shrink-0">
                <div>
                  <h4 className="text-sm font-black uppercase tracking-wider text-[#7c4831] flex items-center gap-1.5">
                    <Bell size={16} /> Thông báo của bạn ({(notifications?.filter((n: any) => !n.isRead).length || 0)})
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNotifications(false)}
                  className="w-10 h-10 flex items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500 hover:text-gray-700 font-bold text-2xl transition-colors"
                  title="Đóng"
                >
                  ✕
                </button>
              </div>

              {pushPermission !== 'granted' && (
                <button
                  type="button"
                  onClick={async () => {
                    await subscribeUserToPush?.(activeStaff.id);
                    if (typeof window !== "undefined" && "Notification" in window) {
                      setPushPermission(Notification.permission);
                    }
                  }}
                  className="btn btn-primary w-full py-2 flex items-center justify-center gap-1 text-[10px] font-black uppercase tracking-wider shrink-0"
                >
                  <Bell size={13} /> Bật Nhận Thông Báo Màn Hình Chờ
                </button>
              )}

              <div className="flex-grow overflow-y-auto space-y-2.5 pr-1">
                {notifications && notifications.length > 0 ? (
                  notifications.map((n: any) => (
                    <div
                      key={n.id}
                      onClick={() => handleNotificationClick(n)}
                      className={`p-3.5 rounded-2xl border text-xs transition-all relative ${n.isRead
                        ? "bg-gray-50 border-gray-100 opacity-75 hover:bg-gray-100/70 cursor-pointer"
                        : "bg-[#7c4831]/5 border-[#7c4831]/20 font-bold cursor-pointer hover:bg-[#7c4831]/10"
                        }`}
                    >
                      {!n.isRead && (
                        <span className="absolute top-3 right-3 w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                      )}
                      <h5 className="text-[#7c4831] font-bold text-[11.5px]">{n.title}</h5>
                      <p className="text-gray-600 mt-1 leading-relaxed text-[11px]">{n.message}</p>
                      <div className="flex items-center justify-between mt-2 pt-1 border-t border-[#7c4831]/5">
                        <span className="text-[9px] text-gray-400 font-mono">{n.createdAt}</span>
                        {(n.link === "requests" || (n.title || "").toLowerCase().includes("ca") || (n.title || "").toLowerCase().includes("đơn") || (n.title || "").toLowerCase().includes("yêu cầu") || (n.message || "").toLowerCase().includes("đổi ca") || (n.message || "").toLowerCase().includes("kéo ca")) && (
                          <span className="text-[10px] text-[#7c4831] font-black flex items-center gap-0.5 hover:underline">
                            Xem đơn yêu cầu →
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-gray-400 italic text-center py-8">Không có thông báo nào.</p>
                )}
              </div>
            </div>
          </div>
        )}
        {/* GPS PERMISSION HELP MODAL */}
        {showGpsHelpModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-[9999] p-4 anim-fadeIn">
            <div className="bg-white rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-2xl relative space-y-4 anim-scaleUp max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-start border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                    <MapPin size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase text-[#7c4831]">
                      Cấp Quyền Định Vị GPS
                    </h3>
                    <p className="text-[10px] text-gray-500 font-semibold">Để xác thực vị trí vào ca</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGpsHelpModal(false)}
                  className="w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-500 font-bold transition-colors cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="p-3 bg-amber-50/80 rounded-2xl border border-amber-200 text-xs text-amber-900 space-y-1">
                <p className="font-bold">⚠️ Trình duyệt đang chặn định vị</p>
                <p className="text-[11px] text-amber-800">
                  Khi bạn bấm nút "Kích hoạt lại yêu cầu GPS", nếu trình duyệt không tự hiện thông báo cấp quyền, bạn làm theo hướng dẫn dưới đây:
                </p>
              </div>

              <div className="space-y-3 text-xs text-gray-700">
                {/* iOS Safari Guide */}
                <div className="p-3 bg-gray-50 rounded-2xl border border-gray-200/70 space-y-1.5">
                  <p className="font-bold text-[#7c4831] flex items-center gap-1.5">
                    📱 Dành cho iPhone (Safari / Chrome):
                  </p>
                  <ol className="list-decimal list-inside text-[11px] space-y-1 text-gray-600 font-medium">
                    <li>Nhấn vào biểu tượng <strong>aA</strong> hoặc <strong>🔒</strong> ở góc trái thanh địa chỉ web.</li>
                    <li>Chọn <strong>Cài đặt trang web</strong> (Website Settings).</li>
                    <li>Mục <strong>Vị trí</strong> ➔ Chọn <strong>Cho phép</strong> (Allow).</li>
                    <li>Quay lại và tải lại trang web.</li>
                  </ol>
                </div>

                {/* Android Chrome Guide */}
                <div className="p-3 bg-gray-50 rounded-2xl border border-gray-200/70 space-y-1.5">
                  <p className="font-bold text-[#7c4831] flex items-center gap-1.5">
                    🤖 Dành cho Android (Chrome / Samsung):
                  </p>
                  <ol className="list-decimal list-inside text-[11px] space-y-1 text-gray-600 font-medium">
                    <li>Nhấn vào biểu tượng <strong>🔒</strong> (ổ khóa) ở góc trái thanh địa chỉ web.</li>
                    <li>Chọn <strong>Quyền</strong> (Permissions) ➔ Bật <strong>Vị trí</strong>.</li>
                    <li>Đảm bảo đã bật <strong>GPS / Vị trí</strong> trên thanh cài đặt nhanh của máy.</li>
                  </ol>
                </div>
              </div>

              <div className="pt-2 space-y-2">
                <button
                  type="button"
                  onClick={() => triggerRequestGps(true)}
                  disabled={isRequestingGps}
                  className="btn w-full py-3 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 bg-[#7c4831] text-white hover:bg-[#643621] shadow-sm cursor-pointer"
                >
                  <Navigation size={14} className={isRequestingGps ? "animate-spin" : ""} />
                  {isRequestingGps ? "Đang gửi yêu cầu GPS..." : "Thử kích hoạt lại GPS ngay"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowGpsHelpModal(false)}
                  className="w-full py-2 text-xs font-bold text-gray-500 hover:text-gray-700 text-center cursor-pointer"
                >
                  Đóng hướng dẫn
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import React, { useState, useRef } from "react";
import { toPng } from "html-to-image";
import { useApp } from "@/context/AppContext";
import { LayoutDashboard, Megaphone, Calendar, FileCheck, Settings, Users, ImagePlus, PlusCircle, MessageSquare, ArrowLeft, ArrowLeftRight, ArrowUp, ArrowDown, ArrowUpDown, GripVertical, Menu, X, ChevronRight, TrendingUp, MapPin, UserCheck, Clock, Gift, Plus, CheckCircle, XCircle, Search, Edit3, Coffee, Send, Bell, ScanLine, AlertTriangle, RefreshCw, LogOut, Lock, DollarSign, Award, Trash2, FileText, ZoomIn, ZoomOut, Camera, Maximize2, Minimize2, Download, Copy, Check, FileSpreadsheet } from "lucide-react";
import Link from "next/link";
import PullToRefresh from "@/components/PullToRefresh";
import ModalPortal from "@/components/ModalPortal";
import { isWebAuthnSupported } from "@/utils/biometrics";
import { clearAuthSessionCookie, setAuthSessionCookie } from "@/utils/authCookie";

const parseTimeToFloat = (timeStr: string) => {
  if (!timeStr) return 0;
  const parts = timeStr.split(":");
  return parseFloat(parts[0]) + (parts[1] ? parseFloat(parts[1]) / 60 : 0);
};

const isShiftInTimeSlot = (startTime: string, endTime: string, slotStart: number, slotEnd: number) => {
  if (!startTime || !endTime) return false;
  let sStart = parseTimeToFloat(startTime);
  let sEnd = parseTimeToFloat(endTime);

  // If overnight shift (e.g. 22:00 to 06:00, 18:00 to 02:00, or 23:00 to 07:00)
  if (sEnd <= sStart) {
    // Part 1: same day (sStart to 24:00)
    const overlapSameDay = Math.max(sStart, slotStart) < Math.min(24, slotEnd);
    // Part 2: early hours next morning (00:00 to sEnd)
    // If slot is KHUYA (00:00 - 06:00), check 0 to sEnd
    const overlapNextDay = slotStart < 6 && Math.max(0, slotStart) < Math.min(sEnd, slotEnd);
    // Part 3: if shift extends past 06:00 next day (e.g. 23:00 to 08:00), check morning slot as well
    const overlapNextMorning = slotStart >= 6 && Math.max(6, slotStart) < Math.min(sEnd, slotEnd);
    return overlapSameDay || overlapNextDay || overlapNextMorning;
  } else {
    // Normal shift e.g. 15:00 - 21:00 or 08:00 - 16:00
    return Math.max(sStart, slotStart) < Math.min(sEnd, slotEnd);
  }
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

export default function AdminPortal() {
  const scheduleCaptureRef = useRef<HTMLDivElement>(null);
  const [isExportingSchedule, setIsExportingSchedule] = useState(false);
  const [exportSuccessMsg, setExportSuccessMsg] = useState<string | null>(null);

  const payrollCaptureRef = useRef<HTMLDivElement>(null);
  const [isExportingPayrollExcel, setIsExportingPayrollExcel] = useState(false);
  const [isExportingPayrollImage, setIsExportingPayrollImage] = useState(false);
  const [previewExportModal, setPreviewExportModal] = useState<{ url: string; title: string; fileName: string } | null>(null);

  const handleExportScheduleImage = async (mode: "download" | "copy" = "download") => {
    if (!scheduleCaptureRef.current || isExportingSchedule) return;
    setIsExportingSchedule(true);
    try {
      const node = scheduleCaptureRef.current;
      const tableEl = node.querySelector("table");
      const contentWidth = Math.max(tableEl ? tableEl.scrollWidth + 36 : 1200, 1150);

      const originalWidth = node.style.width;
      const originalMaxWidth = node.style.maxWidth;
      const originalOverflow = node.style.overflow;

      node.style.width = `${contentWidth}px`;
      node.style.maxWidth = "none";
      node.style.overflow = "visible";

      // Delay for browser reflow
      await new Promise(r => setTimeout(r, 100));

      const isIOS = typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent);
      const isMobile = typeof navigator !== "undefined" && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

      const dataUrl = await toPng(node, {
        cacheBust: true,
        pixelRatio: isIOS ? 1.5 : 2,
        backgroundColor: "#FAF9F6",
        skipFonts: true,
        filter: (domNode: any) => {
          if (domNode?.dataset?.excludeExport === "true") return false;
          return true;
        },
        style: {
          zoom: "100%",
          transform: "none"
        }
      });

      node.style.width = originalWidth;
      node.style.maxWidth = originalMaxWidth;
      node.style.overflow = originalOverflow;

      const todayStr = new Date().toISOString().slice(0, 10);
      const fileName = `Lich-Truc-TheMoods-${todayStr}.png`;

      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const imageFile = new File([blob], fileName, { type: "image/png" });

      // Nếu trên điện thoại (iPhone / Android) -> Dùng Web Share API mở thẳng Zalo / Lưu ảnh
      if (isMobile) {
        if (navigator.canShare && navigator.canShare({ files: [imageFile] })) {
          try {
            await navigator.share({
              files: [imageFile],
              title: "Lịch Trực The Moods",
              text: `Lịch trực The Moods ngày ${todayStr}`
            });
            setExportSuccessMsg("Đã mở chia sẻ ảnh lịch trực thành công!");
            setTimeout(() => setExportSuccessMsg(null), 3500);
            return;
          } catch (shareErr: any) {
            if (shareErr.name === "AbortError") return;
          }
        }
        // Fallback mở popup xem ảnh để người dùng chạm giữ lưu vào iPhone / Android
        setPreviewExportModal({ url: dataUrl, title: "Lịch Trực Toàn Bộ Chi Nhánh", fileName });
        return;
      }

      // Trên Desktop
      if (mode === "download") {
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.download = fileName;
        link.href = downloadUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 60000);

        setExportSuccessMsg("Đã tải toàn bộ bảng lịch trực thành công!");
        setTimeout(() => setExportSuccessMsg(null), 3500);
      } else {
        if (navigator.clipboard && window.ClipboardItem) {
          try {
            await navigator.clipboard.write([
              new ClipboardItem({ "image/png": blob })
            ]);
            setExportSuccessMsg("Đã sao chép ảnh vào bộ nhớ tạm! Bạn có thể dán (Ctrl+V) ngay vào Zalo/Messenger.");
            setTimeout(() => setExportSuccessMsg(null), 4000);
            return;
          } catch (clipErr) {
            console.warn("Clipboard write failed:", clipErr);
          }
        }
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.download = fileName;
        link.href = downloadUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 60000);
        setExportSuccessMsg("Đã tự động tải file ảnh về máy!");
        setTimeout(() => setExportSuccessMsg(null), 3500);
      }
    } catch (err) {
      console.error("Lỗi khi tạo ảnh lịch trực:", err);
      alert("Không thể tạo ảnh lịch trực. Vui lòng thử lại!");
    } finally {
      setIsExportingSchedule(false);
    }
  };

  const handleExportPayrollExcel = async () => {
    if (isExportingPayrollExcel) return;
    setIsExportingPayrollExcel(true);
    try {
      const locId = activeLocation?.id || "govap-branch";
      const cleanLocName = activeLocation?.name ? activeLocation.name.replace(/[\s/\\?%*:|"<>]/g, "_") : "ChiNhanh";
      const fileName = `BangLuong_${cleanLocName}_${payrollFromDate}_den_${payrollToDate}.xlsx`;
      const url = `${getApiBaseUrl()}/api/attendance/payroll/export?locationId=${locId}&fromDate=${payrollFromDate}&toDate=${payrollToDate}`;
      const isMobile = typeof navigator !== "undefined" && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

      const res = await fetch(url);
      if (!res.ok) {
        throw new Error("Không thể tải file Excel từ máy chủ. Vui lòng kiểm tra lại dịch vụ Backend.");
      }
      const blob = await res.blob();
      const excelFile = new File([blob], fileName, {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      });

      // Nếu trên điện thoại (iPhone / Android) -> mở Web Share API để gửi Zalo / Lưu vào Tệp (Files)
      if (isMobile && navigator.canShare && navigator.canShare({ files: [excelFile] })) {
        try {
          await navigator.share({
            files: [excelFile],
            title: fileName,
            text: `Bảng lương The Moods từ ${payrollFromDate} đến ${payrollToDate}`
          });
          setExportSuccessMsg("Đã mở chia sẻ file Excel thành công!");
          setTimeout(() => setExportSuccessMsg(null), 3500);
          return;
        } catch (shareErr: any) {
          if (shareErr.name === "AbortError") return;
        }
      }

      // Tải file trực tiếp
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 60000);

      // Dự phòng cho trình duyệt di động chặn tải qua blob URL
      if (isMobile) {
        window.location.href = url;
      }

      setExportSuccessMsg("Đã xuất và tải file Excel bảng lương thành công!");
      setTimeout(() => setExportSuccessMsg(null), 3500);
    } catch (err: any) {
      console.error("Lỗi xuất Excel:", err);
      try {
        const locId = activeLocation?.id || "govap-branch";
        window.location.href = `${getApiBaseUrl()}/api/attendance/payroll/export?locationId=${locId}&fromDate=${payrollFromDate}&toDate=${payrollToDate}`;
      } catch {
        alert(err.message || "Lỗi khi xuất file Excel. Vui lòng thử lại!");
      }
    } finally {
      setIsExportingPayrollExcel(false);
    }
  };

  const handleExportPayrollImage = async (mode: "download" | "copy" = "download") => {
    if (!payrollCaptureRef.current || isExportingPayrollImage) return;
    setIsExportingPayrollImage(true);
    try {
      const node = payrollCaptureRef.current;
      const tableEl = node.querySelector("table");
      const contentWidth = Math.max(tableEl ? tableEl.scrollWidth + 36 : 1150, 1050);

      const originalWidth = node.style.width;
      const originalMaxWidth = node.style.maxWidth;
      const originalOverflow = node.style.overflow;

      node.style.width = `${contentWidth}px`;
      node.style.maxWidth = "none";
      node.style.overflow = "visible";

      await new Promise(r => setTimeout(r, 100));

      const isIOS = typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent);
      const isMobile = typeof navigator !== "undefined" && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

      const dataUrl = await toPng(node, {
        cacheBust: true,
        // Trên iOS giới hạn pixelRatio ở 1.5 để bảo đảm bộ nhớ Canvas Safari WebKit
        pixelRatio: isIOS ? 1.5 : 2,
        backgroundColor: "#FFFFFF",
        skipFonts: true, // Tránh lỗi SecurityError trên iOS Safari
        filter: (domNode: any) => {
          if (domNode?.dataset?.excludeExport === "true") return false;
          return true;
        },
        style: {
          zoom: "100%",
          transform: "none"
        }
      });

      node.style.width = originalWidth;
      node.style.maxWidth = originalMaxWidth;
      node.style.overflow = originalOverflow;

      const cleanLocName = activeLocation?.name ? activeLocation.name.replace(/[\s/\\?%*:|"<>]/g, "_") : "TheMoods";
      const fileName = `BangLuong_${cleanLocName}_${payrollFromDate}_den_${payrollToDate}.png`;

      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const imageFile = new File([blob], fileName, { type: "image/png" });

      // 1. Nếu trên điện thoại (iPhone & Android)
      if (isMobile) {
        // Ưu tiên mở Share Sheet hệ thống (Zalo, Lưu vào ảnh, Messenger...)
        if (navigator.canShare && navigator.canShare({ files: [imageFile] })) {
          try {
            await navigator.share({
              files: [imageFile],
              title: "Bảng Lương The Moods",
              text: `Bảng lương ${activeLocation?.name || "The Moods"} (${payrollFromDate} đến ${payrollToDate})`
            });
            setExportSuccessMsg("Đã mở chia sẻ ảnh bảng lương thành công!");
            setTimeout(() => setExportSuccessMsg(null), 3500);
            return;
          } catch (shareErr: any) {
            if (shareErr.name === "AbortError") return;
          }
        }

        // Mở popup xem ảnh để người dùng chạm giữ lưu vào Camera Roll / gửi Zalo
        setPreviewExportModal({
          url: dataUrl,
          title: "Ảnh Bảng Lương Chi Nhánh",
          fileName
        });
        return;
      }

      // 2. Nếu trên máy tính (Desktop)
      if (mode === "download") {
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.download = fileName;
        link.href = downloadUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 60000);

        setExportSuccessMsg("Đã tải ảnh toàn bộ bảng lương thành công!");
        setTimeout(() => setExportSuccessMsg(null), 3500);
      } else {
        if (navigator.clipboard && window.ClipboardItem) {
          try {
            await navigator.clipboard.write([
              new ClipboardItem({ "image/png": blob })
            ]);
            setExportSuccessMsg("Đã sao chép ảnh bảng lương vào bộ nhớ tạm! Bạn có thể dán (Ctrl+V) ngay vào nhóm Zalo.");
            setTimeout(() => setExportSuccessMsg(null), 4000);
            return;
          } catch (clipErr) {
            console.warn("Clipboard write failed:", clipErr);
          }
        }
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.download = fileName;
        link.href = downloadUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 60000);
        setExportSuccessMsg("Đã tải file ảnh bảng lương về máy!");
        setTimeout(() => setExportSuccessMsg(null), 3500);
      }
    } catch (err: any) {
      console.error("Lỗi khi tạo ảnh bảng lương:", err);
      alert("Không thể tạo ảnh bảng lương. Vui lòng thử lại!");
    } finally {
      setIsExportingPayrollImage(false);
    }
  };

  const { activeBrand, activeLocation, activeStaff, selectBrandAndLocation, locations, customers, promotions, shifts, requests, feedbacks, menuImage, menuImages, addPromotion, deletePromotion, archivePromotion, approveRequest, rejectRequest, adjustPointsManually, updateMenuImage, updateMenuImages, sendFeedbackReply, logs, addPointsToCustomer, notifications, markNotificationAsRead, subscribeUserToPush, showPushNotificationPrompt, setShowPushNotificationPrompt } = useApp() as any;

  const [page, setPage] = useState("dashboard");
  const [sideOpen, setSideOpen] = useState(false);

  // === NOTE QUẢN LÝ ===
  const [managerNote, setManagerNote] = React.useState("");
  const [managerNoteSaved, setManagerNoteSaved] = React.useState(false);
  const [devTab, setDevTab] = useState("matrix");
  const [selectedDayDetail, setSelectedDayDetail] = useState<string | null>(null);

  // Zoom & Capture states for Schedule
  const [scheduleZoom, setScheduleZoom] = useState<number>(100);
  const [detailZoom, setDetailZoom] = useState<number>(100);

  const [editingCell, setEditingCell] = useState<{ scheduleId?: string; userId: string; userName: string; date: string; dateLabel: string } | null>(null);
  const [cellIsOff, setCellIsOff] = useState(false);
  const [cellIsSecurity, setCellIsSecurity] = useState(false);
  const [cellIsNightShift, setCellIsNightShift] = useState(false);
  const [manualIsSecurity, setManualIsSecurity] = useState(false);
  const [manualIsNightShift, setManualIsNightShift] = useState(false);
  const [cellStartTime, setCellStartTime] = useState("08:00");
  const [cellEndTime, setCellEndTime] = useState("16:00");
  const [cellHasExistingAtt, setCellHasExistingAtt] = useState(false);
  const [cellRecordAttendance, setCellRecordAttendance] = useState(false);
  const [cellCheckInTime, setCellCheckInTime] = useState("08:00");
  const [cellCheckOutTime, setCellCheckOutTime] = useState("16:00");
  const [cellNote, setCellNote] = useState("Ghi nhận / điều chỉnh ca làm");
  const [cellCustomTimes, setCellCustomTimes] = useState(false);
  const [manualCustomTimes, setManualCustomTimes] = useState(false);
  const [showManualLogModal, setShowManualLogModal] = useState(false);
  const [manualStaffId, setManualStaffId] = useState("");
  const [manualStaffSearch, setManualStaffSearch] = useState("");
  const [dailyStaffSearches, setDailyStaffSearches] = useState<{ [key: string]: string }>({});
  const [adjStaffSearch, setAdjStaffSearch] = useState("");
  const [wageStaffSearch, setWageStaffSearch] = useState("");
  const [manualDate, setManualDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [manualStartTime, setManualStartTime] = useState("08:00");
  const [manualEndTime, setManualEndTime] = useState("16:00");
  const [manualRecordAttendance, setManualRecordAttendance] = useState(true);
  const [manualCheckInTime, setManualCheckInTime] = useState("08:00");
  const [manualCheckOutTime, setManualCheckOutTime] = useState("16:00");
  const [manualNote, setManualNote] = useState("Tăng ca đột xuất");
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [manualLogMode, setManualLogMode] = useState<"schedule" | "attendance">("schedule");

  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [adminAllowedLocations, setAdminAllowedLocations] = useState<Array<{ userId: string; locationId: string; locationName: string; brandId: string; roleId: number }>>([]);
  const [showBranchSwitcher, setShowBranchSwitcher] = useState(false);

  // Kiểm tra phiên đăng nhập và phân quyền Admin (RoleId 1 hoặc 2)
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const storedUser = localStorage.getItem("moods_auth_user");
    const storedStaff = localStorage.getItem("moods_active_staff");

    if (!storedUser && !storedStaff) {
      clearAuthSessionCookie();
      window.location.href = "/";
      return;
    }

    let roleId = 3;
    let userId = "";
    let locationId = "";
    try {
      if (storedUser) {
        const parsed = JSON.parse(storedUser);
        roleId = Number(parsed.RoleId || parsed.roleId) || roleId;
        userId = parsed.Id || parsed.id || userId;
        locationId = parsed.LocationId || parsed.locationId || locationId;
      }
      if (storedStaff) {
        const parsed = JSON.parse(storedStaff);
        if (parsed.roleId) roleId = Number(parsed.roleId) || roleId;
        if (!userId && parsed.id) userId = parsed.id;
        if (!locationId && parsed.locationId) locationId = parsed.locationId;
      }
    } catch {}

    if (roleId !== 1 && roleId !== 2) {
      window.location.href = "/staff";
      return;
    }

    setAuthSessionCookie({ userId: userId || "st-2", roleId, locationId });
    setIsAuthChecking(false);
  }, []);

  // Tải danh sách chi nhánh mà tài khoản Admin được phân quyền quản lý
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    let uid = activeStaff?.id || "";
    let phone = activeStaff?.phone || activeStaff?.phoneNumber || "";
    try {
      const storedStaff = JSON.parse(localStorage.getItem("moods_active_staff") || "{}");
      const storedAuth = JSON.parse(localStorage.getItem("moods_auth_user") || "{}");
      if (!uid) uid = storedStaff.id || storedAuth.id || storedAuth.Id || "";
      if (!phone) phone = storedStaff.phone || storedStaff.phoneNumber || storedAuth.phoneNumber || storedAuth.PhoneNumber || "";
    } catch {}

    if (!uid && !phone) return;

    fetch(`${getApiBaseUrl()}/api/auth/admin/my-locations?userId=${encodeURIComponent(uid)}&phone=${encodeURIComponent(phone)}`)
      .then(res => (res.ok ? res.json() : []))
      .then(data => {
        if (Array.isArray(data)) {
          setAdminAllowedLocations(data);
        }
      })
      .catch(() => {});
  }, [activeStaff?.id, activeStaff?.phone, activeStaff?.phoneNumber]);

  const handleSwitchAdminBranch = (targetLocId: string) => {
    const target = adminAllowedLocations.find(l => l.locationId === targetLocId);
    if (!target) return;

    try {
      const storedStaff = JSON.parse(localStorage.getItem("moods_active_staff") || "{}");
      if (storedStaff && (storedStaff.id || storedStaff.phoneNumber)) {
        localStorage.setItem("moods_active_staff", JSON.stringify({
          ...storedStaff,
          id: target.userId || storedStaff.id,
          locationId: target.locationId,
          locationName: target.locationName
        }));
      }
      const storedAuth = JSON.parse(localStorage.getItem("moods_auth_user") || "{}");
      if (storedAuth && (storedAuth.id || storedAuth.Id || storedAuth.phoneNumber || storedAuth.PhoneNumber)) {
        localStorage.setItem("moods_auth_user", JSON.stringify({
          ...storedAuth,
          id: target.userId || storedAuth.id || storedAuth.Id,
          Id: target.userId || storedAuth.Id || storedAuth.id,
          locationId: target.locationId,
          LocationId: target.locationId,
          locationName: target.locationName,
          LocationName: target.locationName
        }));
      }
    } catch {}

    const matchedLoc = locations?.find((l: any) => l.id === target.locationId);
    const brandId = target.brandId || matchedLoc?.brandId;
    if (selectBrandAndLocation && brandId) {
      selectBrandAndLocation(brandId, target.locationId);
    }
    setShowBranchSwitcher(false);
  };

  // Khóa phân quyền: Admin (RoleId == 2) chỉ được phép xem các chi nhánh mình được set làm Admin
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    let userRoleId: number | null = null;
    let userLocId: string | null = null;

    try {
      const storedStaff = JSON.parse(localStorage.getItem("moods_active_staff") || "{}");
      const storedAuth = JSON.parse(localStorage.getItem("moods_auth_user") || "{}");
      userRoleId = storedStaff.roleId || storedAuth.RoleId || storedAuth.roleId || null;
      userLocId = storedStaff.locationId || storedAuth.LocationId || storedAuth.locationId || null;
    } catch {}

    if (activeStaff) {
      if (activeStaff.roleId) userRoleId = activeStaff.roleId;
      if (activeStaff.locationId) userLocId = activeStaff.locationId;
    }

    // Nếu là Admin (roleId == 2), kiểm tra theo danh sách chi nhánh được cấp quyền
    if (userRoleId === 2 && locations && locations.length > 0) {
      if (adminAllowedLocations.length > 0) {
        const isAllowed = activeLocation && adminAllowedLocations.some(a => a.locationId === activeLocation.id);
        if (!isAllowed) {
          const fallbackId = adminAllowedLocations.find(a => a.locationId === userLocId)?.locationId || adminAllowedLocations[0].locationId;
          const matchedLoc = locations.find((l: any) => l.id === fallbackId);
          if (matchedLoc && selectBrandAndLocation) {
            selectBrandAndLocation(matchedLoc.brandId, matchedLoc.id);
          }
        }
      } else if (userLocId) {
        if (!activeLocation || activeLocation.id !== userLocId) {
          const matchedLoc = locations.find((l: any) => l.id === userLocId);
          if (matchedLoc && selectBrandAndLocation) {
            selectBrandAndLocation(matchedLoc.brandId, matchedLoc.id);
          }
        }
      }
    }
  }, [activeStaff?.locationId, activeStaff?.roleId, activeLocation?.id, locations, selectBrandAndLocation, adminAllowedLocations]);

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      setManagerNote(localStorage.getItem("moods_manager_note") || "");
    }
  }, []);
  const handleSaveManagerNote = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${activeLocation?.id || "govap-branch"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          { configKey: "ManagerNote", configValue: managerNote }
        ])
      });
      if (res.ok) {
        alert("Cập nhật ghi chú của quản lý thành công!");
        fetchHrmConfigs();
      } else {
        alert("Không thể cập nhật ghi chú!");
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối khi cập nhật ghi chú!");
    }
  };

  const handleRefreshAll = async () => {
    try {
      if (typeof fetchStaff === "function") await fetchStaff();
      if (typeof fetchHrmConfigs === "function") await fetchHrmConfigs();
      if (typeof fetchAvailabilities === "function") await fetchAvailabilities();
      if (typeof fetchOfficialSchedules === "function") await fetchOfficialSchedules();
      if (typeof fetchPayrollData === "function") await fetchPayrollData();
    } catch (err) {
      console.error("Refresh error:", err);
    }
  };

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const savedPage = localStorage.getItem("moods_admin_active_page");
      if (savedPage) {
        setPage(savedPage);
      }
    }
  }, []);

  const handleSetPage = (key: string) => {
    setPage(key);
    if (typeof window !== "undefined") {
      localStorage.setItem("moods_admin_active_page", key);
    }
  };
  const [showNotification, setShowNotification] = useState(false);
  const [pushPermission, setPushPermission] = useState<string>("");

  // React.useEffect(() => {
  //   if (showPushNotificationPrompt) {
  //     setShowNotification(true);
  //     setShowPushNotificationPrompt(false);
  //   }
  // }, [showPushNotificationPrompt]);

  React.useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setPushPermission(Notification.permission);
    }
  }, [showNotification]);

  const handleNotificationClick = (n: any) => {
    if (!n.isRead) markNotificationAsRead?.(n.id);
    setShowNotification(false);
    const titleLower = (n.title || "").toLowerCase();
    const msgLower = (n.message || "").toLowerCase();
    if (n.link === "requests" || titleLower.includes("ca") || titleLower.includes("đơn") || titleLower.includes("nghỉ") || titleLower.includes("yêu cầu") || msgLower.includes("đổi ca") || msgLower.includes("kéo ca") || msgLower.includes("nghỉ phép")) {
      handleSetPage("requests");
    } else if (n.link === "schedule" || titleLower.includes("lịch") || msgLower.includes("lịch")) {
      handleSetPage("schedule");
    }
  };

  const [desktopExpanded, setDesktopExpanded] = useState(true);

  // Staff Management States
  const [staffList, setStaffList] = useState<any[]>([]);
  const [newStaffPhone, setNewStaffPhone] = useState("");
  const [newStaffName, setNewStaffName] = useState("");
  const [newStaffRole, setNewStaffRole] = useState(3);
  const [newStaffWage, setNewStaffWage] = useState("25000");
  const [staffLoading, setStaffLoading] = useState(false);

  // Staff Editing States
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [editStaffName, setEditStaffName] = useState("");
  const [editStaffPhone, setEditStaffPhone] = useState("");
  const [editStaffWage, setEditStaffWage] = useState("");
  const [editStaffNewPin, setEditStaffNewPin] = useState("");
  const [editStaffResetPin, setEditStaffResetPin] = useState(false);

  // Staff Profile Edit Permissions (configured by Admin per branch)
  const [staffProfileEditPerms, setStaffProfileEditPerms] = useState<{
    fullName: boolean;
    phoneNumber: boolean;
    pin: boolean;
  }>({
    fullName: true,
    phoneNumber: false,
    pin: true,
  });
  const [savingProfilePerms, setSavingProfilePerms] = useState(false);
  const [profilePermsSavedMsg, setProfilePermsSavedMsg] = useState<string | null>(null);

  // Schedule Management States
  const [selectedScheduleDate, setSelectedScheduleDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedScheduleStaffId, setSelectedScheduleStaffId] = useState("");
  const [selectedScheduleStaffIds, setSelectedScheduleStaffIds] = useState<string[]>([]);
  const [schedStartTime, setSchedStartTime] = useState("08:00");
  const [schedEndTime, setSchedEndTime] = useState("12:00");
  const [isRegGateLocked, setIsRegGateLocked] = useState(false);
  const [availabilitiesList, setAvailabilitiesList] = useState<any[]>([]);
  const [officialSchedulesList, setOfficialSchedulesList] = useState<any[]>([]);
  const [filterByAvailability, setFilterByAvailability] = useState(true);
  const [weekOffset, setWeekOffset] = useState(0); // 0 = tuần này, 1 = tuần sau
  const [showSchedModal, setShowSchedModal] = useState(false);
  const [editingSchedId, setEditingSchedId] = useState<string | null>(null);
  const [staffSearchQuery, setStaffSearchQuery] = useState("");

  const handleCreateOrUpdateSchedule = async () => {
    if (!schedStartTime || !schedEndTime) {
      alert("Vui lòng chọn giờ bắt đầu và kết thúc!");
      return;
    }

    if (editingSchedId) {
      if (selectedScheduleStaffIds.length === 0) {
        alert("Vui lòng chọn ít nhất một nhân sự để xếp ca!");
        return;
      }
      const firstUid = selectedScheduleStaffIds[0];
      const otherUids = selectedScheduleStaffIds.slice(1);

      try {
        const res = await fetch(`${getApiBaseUrl()}/api/attendance/schedules/${editingSchedId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: firstUid,
            locationId: activeLocation?.id || "govap-branch",
            date: selectedScheduleDate,
            startTime: schedStartTime,
            endTime: schedEndTime,
            createdBy: "Admin"
          })
        });
        const data = await res.json();
        if (!res.ok) {
          alert(data.message || "Cập nhật ca trực thất bại!");
          return;
        }

        if (otherUids.length > 0) {
          const promises = otherUids.map(async (uid) => {
            const resPost = await fetch(`${getApiBaseUrl()}/api/attendance/schedules`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                userId: uid,
                locationId: activeLocation?.id || "govap-branch",
                date: selectedScheduleDate,
                startTime: schedStartTime,
                endTime: schedEndTime,
                createdBy: "Admin"
              })
            });
            return { ok: resPost.ok, userId: uid };
          });

          const results = await Promise.all(promises);
          const failed = results.filter(r => !r.ok);
          if (failed.length > 0) {
            alert(`Cập nhật thành công. Tuy nhiên, đã xảy ra lỗi khi thêm ${failed.length} nhân viên khác.`);
          } else {
            alert("Cập nhật lịch trực thành công!");
          }
        } else {
          alert("Cập nhật lịch trực thành công!");
        }

        fetchOfficialSchedules();
        setShowSchedModal(false);
        setEditingSchedId(null);
      } catch (err) {
        console.error(err);
        alert("Lỗi kết nối khi cập nhật ca trực!");
      }
    } else {
      // Creating new schedule(s)
      if (selectedScheduleStaffIds.length === 0) {
        alert("Vui lòng chọn ít nhất một nhân sự để xếp ca!");
        return;
      }

      try {
        const promises = selectedScheduleStaffIds.map(async (uid) => {
          const res = await fetch(`${getApiBaseUrl()}/api/attendance/schedules`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId: uid,
              locationId: activeLocation?.id || "govap-branch",
              date: selectedScheduleDate,
              startTime: schedStartTime,
              endTime: schedEndTime,
              createdBy: "Admin"
            })
          });
          return { ok: res.ok, userId: uid };
        });

        const results = await Promise.all(promises);
        const failed = results.filter(r => !r.ok);

        if (failed.length === 0) {
          alert("Xếp  chính thức thành công cho các nhân viên đã chọn!");
        } else {
          alert(`Xếp ca hoàn tất với ${failed.length} ca thất bại (do đã tồn tại lịch hoặc lỗi).`);
        }

        fetchOfficialSchedules();
        setShowSchedModal(false);
        setEditingSchedId(null);
      } catch (err) {
        console.error(err);
        alert("Lỗi kết nối khi xếp ca!");
      }
    }
  };

  const handleDeleteSchedule = async (schedId: string) => {
    if (!confirm("Bạn có chắc muốn xóa lịch trực này?")) return;
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/schedules/${schedId}`, { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        alert("Xóa lịch trực thành công!");
        fetchOfficialSchedules();
        setShowSchedModal(false);
        setEditingSchedId(null);
      } else {
        alert(data.message || "Xóa lịch trực thất bại!");
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối!");
    }
  };

  // Payroll States
  const [payrollList, setPayrollList] = useState<any[]>([]);
  const [draggedPayrollUserId, setDraggedPayrollUserId] = useState<string | null>(null);
  const [dragOverPayrollUserId, setDragOverPayrollUserId] = useState<string | null>(null);
  const [payrollOrderSaving, setPayrollOrderSaving] = useState(false);
  const [payrollOrderSavedMsg, setPayrollOrderSavedMsg] = useState<string | null>(null);
  const [showPayrollReorderModal, setShowPayrollReorderModal] = useState(false);
  const [reorderDraftList, setReorderDraftList] = useState<any[]>([]);
  const [touchDragIdx, setTouchDragIdx] = useState<number | null>(null);
  const [touchOverIdx, setTouchOverIdx] = useState<number | null>(null);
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
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });
  const [payrollLoading, setPayrollLoading] = useState(false);
  const [payrollStaffSearch, setPayrollStaffSearch] = useState("");
  const [payrollSelectedMonth, setPayrollSelectedMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [monthlyPayrollPayouts, setMonthlyPayrollPayouts] = useState<Record<string, Record<string, { paid: boolean; paidAt: string; amount: number; paidBy: string; userName?: string }>>>({});
  const [payrollPayoutSavingUserId, setPayrollPayoutSavingUserId] = useState<string | null>(null);
  const [payrollPayoutMsg, setPayrollPayoutMsg] = useState<string | null>(null);

  // Dynamic Penalties/Configs
  const [latePenaltyRule, setLatePenaltyRule] = useState("10:-50000,20:-100000,30:-200000");
  const [holidaysStr, setHolidaysStr] = useState("2026-01-01,2026-04-30,2026-05-01");
  const [activeBonusStr, setActiveBonusStr] = useState("100000");

  // Adjustments & Config Tab State
  const [adjActiveTab, setAdjActiveTab] = useState("payroll"); // "payroll", "history", "rules", "holidays", "wage_periods"
  
  const getVnTodayStr = () => new Date(Date.now() + 7 * 3600000).toISOString().split("T")[0];

  // Staff Wage Periods (Lịch sử mức lương theo thời kỳ)
  const [staffWagePeriodsList, setStaffWagePeriodsList] = useState<any[]>([]);
  const [wageStaffId, setWageStaffId] = useState("");
  const [wageAmount, setWageAmount] = useState("");
  const [wageMode, setWageMode] = useState<"continuous" | "range">("continuous");
  const [wageFromDate, setWageFromDate] = useState(() => new Date(Date.now() + 7 * 3600000).toISOString().split("T")[0]);
  const [wageToDate, setWageToDate] = useState("");
  const [wageNote, setWageNote] = useState("");
  const [editingWageId, setEditingWageId] = useState<string | null>(null);
  const [wageSearchQuery, setWageSearchQuery] = useState("");
  const [editStaffWageEffectiveDate, setEditStaffWageEffectiveDate] = useState(() => new Date(Date.now() + 7 * 3600000).toISOString().split("T")[0]);
  const [configActiveTab, setConfigActiveTab] = useState("gps"); // "gps", "biometrics", "pin"
  const [oldPin, setOldPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [newHolidayMultiplier, setNewHolidayMultiplier] = useState("2.0");
  const [newHolidayFlatBonus, setNewHolidayFlatBonus] = useState("0");

  // Late Penalty Parameters States
  const [latePenaltyStartMinutes, setLatePenaltyStartMinutes] = useState("10");
  const [latePenaltyBaseAmount, setLatePenaltyBaseAmount] = useState("50000");
  const [latePenaltyIntervalMinutes, setLatePenaltyIntervalMinutes] = useState("10");
  const [latePenaltyMultiplier, setLatePenaltyMultiplier] = useState("2");
  const [latePenaltyMaxAmount, setLatePenaltyMaxAmount] = useState("500000");
  const [holidayMultiplier, setHolidayMultiplier] = useState("2.0");
  const [securityAllowancePerHour, setSecurityAllowancePerHour] = useState("2000");
  const [nightAllowancePerHour, setNightAllowancePerHour] = useState("5000");

  // GPS Configuration States
  const [gpsLatitude, setGpsLatitude] = useState("10.8315");
  const [gpsLongitude, setGpsLongitude] = useState("106.6645");
  const [gpsRadius, setGpsRadius] = useState("50");
  const [addressSearchQuery, setAddressSearchQuery] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);

  // Detailed Holidays list
  const [detailedHolidaysList, setDetailedHolidaysList] = useState<any[]>([]);
  const [newHolidayDate, setNewHolidayDate] = useState("");
  const [newHolidayNote, setNewHolidayNote] = useState("");

  // Adjustments (individual bonus/penalty) list
  const [adjustmentsList, setAdjustmentsList] = useState<any[]>([]);

  // Form for adding new adjustment
  const [newAdjEmployeeId, setNewAdjEmployeeId] = useState("");
  const [newAdjType, setNewAdjType] = useState("bonus"); // "bonus" or "penalty"
  const [newAdjUnit, setNewAdjUnit] = useState("co_dinh"); // "lan", "phut", "co_dinh"
  const [newAdjQuantity, setNewAdjQuantity] = useState("1");
  const [newAdjAmountPerUnit, setNewAdjAmountPerUnit] = useState("50000");
  const [newAdjDate, setNewAdjDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [newAdjNote, setNewAdjNote] = useState("");
  const [allConfigsList, setAllConfigsList] = useState<any[]>([]);

  // Penalty Modal States
  const [showPenaltyModal, setShowPenaltyModal] = useState(false);
  const [selectedPenaltyEmployee, setSelectedPenaltyEmployee] = useState<any>(null);

  // Shift Details Modal States
  const [showShiftDetailsModal, setShowShiftDetailsModal] = useState(false);
  const [selectedShiftDetailsStaff, setSelectedShiftDetailsStaff] = useState<any>(null);

  // Grouped Adjustments Details Modal States
  const [showAdjDetailModal, setShowAdjDetailModal] = useState(false);
  const [selectedAdjGroup, setSelectedAdjGroup] = useState<any>(null);
  const [editingAdjIndex, setEditingAdjIndex] = useState<number | null>(null);
  const [editingAdjId, setEditingAdjId] = useState<string | null>(null);
  const [editingAutoKey, setEditingAutoKey] = useState<string | null>(null);

  // Staff Skills States
  const [skillsList, setSkillsList] = useState<any[]>([]);
  const [selectedNewStaffSkills, setSelectedNewStaffSkills] = useState<string[]>([]);
  const [selectedEditStaffSkills, setSelectedEditStaffSkills] = useState<string[]>([]);
  const [newSkillInput, setNewSkillInput] = useState("");


  const [currentUserPhone, setCurrentUserPhone] = useState("");
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const storedUser = localStorage.getItem("moods_auth_user");
      if (storedUser) {
        try {
          const parsed = JSON.parse(storedUser);
          setCurrentUserPhone(parsed.PhoneNumber || parsed.phone || "admin");
        } catch {
          setCurrentUserPhone("admin");
        }
      } else {
        const storedStaff = localStorage.getItem("moods_active_staff");
        if (storedStaff) {
          try {
            const parsed = JSON.parse(storedStaff);
            setCurrentUserPhone(parsed.phone || "admin");
          } catch {
            setCurrentUserPhone("admin");
          }
        }
      }
    }
  }, []);

  // Leaflet map picker initialization
  const mapRef = React.useRef<any>(null);
  const markerRef = React.useRef<any>(null);
  const circleRef = React.useRef<any>(null);
  const isUpdatingFromMap = React.useRef<boolean>(false);

  const gpsLatitudeRef = React.useRef(gpsLatitude);
  const gpsLongitudeRef = React.useRef(gpsLongitude);
  const gpsRadiusRef = React.useRef(gpsRadius);

  React.useEffect(() => {
    gpsLatitudeRef.current = gpsLatitude;
  }, [gpsLatitude]);

  React.useEffect(() => {
    gpsLongitudeRef.current = gpsLongitude;
  }, [gpsLongitude]);

  React.useEffect(() => {
    gpsRadiusRef.current = gpsRadius;
  }, [gpsRadius]);

  React.useEffect(() => {
    if (page !== "config" || configActiveTab !== "gps" || typeof window === "undefined") return;

    let intervalId: any;
    const initMap = () => {
      const L = (window as any).L;
      if (!L) return false;

      const latNum = parseFloat(gpsLatitudeRef.current) || 10.8315;
      const lngNum = parseFloat(gpsLongitudeRef.current) || 106.6645;
      const radiusNum = parseFloat(gpsRadiusRef.current) || 50;

      const mapEl = document.getElementById("map-picker");
      if (!mapEl) return false;

      if (mapRef.current) {
        try {
          mapRef.current.remove();
        } catch (e) {
          console.error("Error removing map instance:", e);
        }
        mapRef.current = null;
      }

      if (mapEl && (mapEl as any)._leaflet_id) {
        (mapEl as any)._leaflet_id = null;
      }

      const map = L.map("map-picker").setView([latNum, lngNum], 16);
      mapRef.current = map;

      L.tileLayer("https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}", {
        maxZoom: 20,
        subdomains: ["mt0", "mt1", "mt2", "mt3"],
        attribution: "© Google Maps"
      }).addTo(map);

      const marker = L.marker([latNum, lngNum], { draggable: true }).addTo(map);
      markerRef.current = marker;

      const circle = L.circle([latNum, lngNum], {
        color: "#7c4831",
        fillColor: "#7c4831",
        fillOpacity: 0.15,
        radius: radiusNum
      }).addTo(map);
      circleRef.current = circle;

      // Handle marker drag end
      marker.on("dragend", () => {
        isUpdatingFromMap.current = true;
        const position = marker.getLatLng();
        const latStr = position.lat.toFixed(6);
        const lngStr = position.lng.toFixed(6);
        setGpsLatitude(latStr);
        setGpsLongitude(lngStr);
        circle.setLatLng(position);
        fetchAddressFromCoords(latStr, lngStr);
        setTimeout(() => { isUpdatingFromMap.current = false; }, 100);
      });

      // Handle map click
      map.on("click", (e: any) => {
        isUpdatingFromMap.current = true;
        const coords = e.latlng;
        const latStr = coords.lat.toFixed(6);
        const lngStr = coords.lng.toFixed(6);
        marker.setLatLng(coords);
        circle.setLatLng(coords);
        setGpsLatitude(latStr);
        setGpsLongitude(lngStr);
        fetchAddressFromCoords(latStr, lngStr);
        setTimeout(() => { isUpdatingFromMap.current = false; }, 100);
      });

      return true;
    };

    // Try to initialize immediately, otherwise check periodically
    if (!initMap()) {
      intervalId = setInterval(() => {
        if (initMap()) {
          clearInterval(intervalId);
        }
      }, 100);
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [configActiveTab, page, activeLocation?.id]);

  React.useEffect(() => {
    if (circleRef.current && gpsRadius) {
      const radiusNum = parseFloat(gpsRadius) || 50;
      circleRef.current.setRadius(radiusNum);
    }
  }, [gpsRadius]);

  React.useEffect(() => {
    if (isUpdatingFromMap.current) return;
    const lat = parseFloat(gpsLatitude);
    const lng = parseFloat(gpsLongitude);
    if (!isNaN(lat) && !isNaN(lng)) {
      if (markerRef.current) markerRef.current.setLatLng([lat, lng]);
      if (circleRef.current) circleRef.current.setLatLng([lat, lng]);
      if (mapRef.current) mapRef.current.panTo([lat, lng]);
    }
  }, [gpsLatitude, gpsLongitude]);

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

    const phone = currentUserPhone || "admin";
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
          displayName: phone,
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
          body: JSON.stringify({ phoneNumber: phone, biometricKey: bioKey, locationId: activeLocation?.id || "govap-branch" }) // Staff-per-Branch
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

  const handleLogout = () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem("moods_active_staff");
      localStorage.removeItem("moods_auth_user");
    }
    clearAuthSessionCookie();
    window.location.href = "/";
  };

  // Promos
  const [promoTitle, setPromoTitle] = useState("");
  const [promoDesc, setPromoDesc] = useState("");
  const [promoImg, setPromoImg] = useState("https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=600&q=80");
  const [promoExpiry, setPromoExpiry] = useState("");

  // Points
  const [editPhone, setEditPhone] = useState("");
  const [editPts, setEditPts] = useState("");

  // Feedback Chat
  const [selectedFeedbackPhone, setSelectedFeedbackPhone] = useState<string | null>(null);

  // QR Scanner State
  const [qrInput, setQrInput] = useState("");
  const [qrBillAmt, setQrBillAmt] = useState("");
  const [qrLookupResult, setQrLookupResult] = useState<any>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState("");
  const [qrSuccess, setQrSuccess] = useState("");
  const [qrActiveTab, setQrActiveTab] = useState<"scan" | "loyalty" | "customers">("scan");

  const locked = activeBrand?.status === "suspended" || activeLocation?.status === "suspended";

  const fetchAddressFromCoords = async (lat: string, lon: string) => {
    try {
      const res = await fetch(`/proxy/nominatim/reverse?format=json&lat=${lat}&lon=${lon}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.display_name) {
          let addr = data.display_name;
          addr = addr.replace(/, 7\d{5}/g, "");
          addr = addr.replace(/, Việt Nam$/g, "");
          setAddressSearchQuery(addr);
        }
      }
    } catch (err) {
      console.error("Failed to reverse geocode:", err);
    }
  };

  const fetchStaff = async () => {
    try {
      // Staff-per-Branch: lọc Staff theo Branch hiện tại
      const locId = activeLocation?.id || "govap-branch";
      const res = await fetch(`${getApiBaseUrl()}/api/auth/staff?locationId=${locId}`);
      if (res.ok) {
        const data = await res.json();
        setStaffList(data);
      }
    } catch (err) {
      console.error("Failed to fetch staff:", err);
    }
  };
  const fetchHrmConfigs = async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${activeLocation?.id || "govap-branch"}`);
      if (res.ok) {
        const data = await res.json();
        setAllConfigsList(data);
        const lockVal = data.find((c: any) => c.configKey === "ShiftRegistrationLocked")?.configValue;
        setIsRegGateLocked(lockVal === "true");

        const lateVal = data.find((c: any) => c.configKey === "LatePenaltyRule")?.configValue;
        if (lateVal) setLatePenaltyRule(lateVal);

        const holVal = data.find((c: any) => c.configKey === "Holidays")?.configValue;
        if (holVal) setHolidaysStr(holVal);

        const bonVal = data.find((c: any) => c.configKey === "ActiveBonus")?.configValue;
        if (bonVal) setActiveBonusStr(bonVal);

        // New formula keys
        const startVal = data.find((c: any) => c.configKey === "LatePenaltyStartMinutes")?.configValue;
        if (startVal) setLatePenaltyStartMinutes(startVal);

        const baseVal = data.find((c: any) => c.configKey === "LatePenaltyBaseAmount")?.configValue;
        if (baseVal) setLatePenaltyBaseAmount(baseVal);

        const intervalVal = data.find((c: any) => c.configKey === "LatePenaltyIntervalMinutes")?.configValue;
        if (intervalVal) setLatePenaltyIntervalMinutes(intervalVal);

        const multVal = data.find((c: any) => c.configKey === "LatePenaltyMultiplier")?.configValue;
        if (multVal) setLatePenaltyMultiplier(multVal);

        const holMultVal = data.find((c: any) => c.configKey === "HolidayMultiplier")?.configValue;
        if (holMultVal) setHolidayMultiplier(holMultVal);

        const maxAmtVal = data.find((c: any) => c.configKey === "LatePenaltyMaxAmount")?.configValue;
        if (maxAmtVal) setLatePenaltyMaxAmount(maxAmtVal);

        const secVal = data.find((c: any) => c.configKey === "SecurityAllowancePerHour")?.configValue;
        if (secVal) setSecurityAllowancePerHour(secVal);

        const nightVal = data.find((c: any) => c.configKey === "NightAllowancePerHour")?.configValue;
        if (nightVal) setNightAllowancePerHour(nightVal);

        const latVal = data.find((c: any) => c.configKey === "GpsLatitude")?.configValue;
        if (latVal) setGpsLatitude(latVal);

        const lngVal = data.find((c: any) => c.configKey === "GpsLongitude")?.configValue;
        if (lngVal) setGpsLongitude(lngVal);

        const radVal = data.find((c: any) => c.configKey === "GpsRadius")?.configValue;
        if (radVal) setGpsRadius(radVal);

        const noteVal = data.find((c: any) => c.configKey === "ManagerNote")?.configValue;
        if (noteVal) setManagerNote(noteVal);

        const profilePermsVal = data.find((c: any) => c.configKey === "StaffProfileEditPermissions")?.configValue;
        if (profilePermsVal) {
          try {
            const parsedPerms = JSON.parse(profilePermsVal);
            setStaffProfileEditPerms({
              fullName: parsedPerms.fullName ?? true,
              phoneNumber: parsedPerms.phoneNumber ?? false,
              pin: parsedPerms.pin ?? true,
            });
          } catch {
            setStaffProfileEditPerms({ fullName: true, phoneNumber: false, pin: true });
          }
        } else {
          setStaffProfileEditPerms({ fullName: true, phoneNumber: false, pin: true });
        }

        if (latVal && lngVal) {
          fetchAddressFromCoords(latVal, lngVal);
        }

        // Detailed Holidays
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

        // Adjustments
        const adjVal = data.find((c: any) => c.configKey === "Adjustments")?.configValue;
        if (adjVal) {
          try {
            const parsed = JSON.parse(adjVal);
            if (Array.isArray(parsed)) {
              setAdjustmentsList(parsed.map((item: any, i: number) => ({
                ...item,
                Id: item.Id || item.id || `adj_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`
              })));
            } else {
              setAdjustmentsList([]);
            }
          } catch {
            setAdjustmentsList([]);
          }
        } else {
          setAdjustmentsList([]);
        }

        // Staff Wage Periods (Lịch sử mức lương theo thời kỳ)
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

        // Monthly Payroll Payouts (Trạng thái đã lĩnh lương theo tháng)
        const payoutsVal = data.find((c: any) => c.configKey === "MonthlyPayrollPayouts")?.configValue;
        if (payoutsVal) {
          try {
            const parsedPayouts = JSON.parse(payoutsVal);
            setMonthlyPayrollPayouts(parsedPayouts && typeof parsedPayouts === "object" && !Array.isArray(parsedPayouts) ? parsedPayouts : {});
          } catch {
            setMonthlyPayrollPayouts({});
          }
        } else {
          setMonthlyPayrollPayouts({});
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchAvailabilities = async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/availability?locationId=${activeLocation?.id || "govap-branch"}`);
      if (res.ok) {
        const data = await res.json();
        setAvailabilitiesList(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchOfficialSchedules = async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/schedules?locationId=${activeLocation?.id || "govap-branch"}`);
      if (res.ok) {
        const data = await res.json();
        setOfficialSchedulesList(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchPayrollData = async (customFrom?: string, customTo?: string) => {
    const fromVal = typeof customFrom === "string" ? customFrom : payrollFromDate;
    const toVal = typeof customTo === "string" ? customTo : payrollToDate;
    setPayrollLoading(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/payroll?locationId=${activeLocation?.id || "govap-branch"}&fromDate=${fromVal}&toDate=${toVal}`);
      if (res.ok) {
        const data = await res.json();
        setPayrollList(data);
      }
      await fetchOfficialSchedules();
    } catch (err) {
      console.error(err);
    } finally {
      setPayrollLoading(false);
    }
  };

  const savePayrollStaffOrder = async (orderedList: any[]) => {
    setPayrollOrderSaving(true);
    setPayrollOrderSavedMsg(null);
    try {
      const orderIds = orderedList.map((item: any) => item.userId).filter(Boolean);
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${activeLocation?.id || "govap-branch"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          {
            configKey: "PayrollStaffOrder",
            configValue: JSON.stringify(orderIds),
            description: "Thứ tự hiển thị nhân sự trên bảng lương và file Excel",
          },
        ]),
      });
      if (res.ok) {
        setPayrollOrderSavedMsg("Đã lưu thứ tự (Excel tự cập nhật)");
        setTimeout(() => setPayrollOrderSavedMsg(null), 2500);
      }
    } catch (err) {
      console.error("Lỗi lưu thứ tự bảng lương:", err);
    } finally {
      setPayrollOrderSaving(false);
    }
  };

  const movePayrollStaff = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= payrollList.length) return;
    const nextList = [...payrollList];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(targetIndex, 0, moved);
    setPayrollList(nextList);
    savePayrollStaffOrder(nextList);
  };

  const getActivePayrollMonthKey = () => {
    if (payrollSelectedMonth && /^\d{4}-\d{2}$/.test(payrollSelectedMonth)) {
      return payrollSelectedMonth;
    }
    if (payrollFromDate && payrollFromDate.length >= 7) {
      return payrollFromDate.slice(0, 7);
    }
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  };

  const formatShortPaidDate = (iso?: string) => {
    if (!iso) return "";
    try {
      const d = new Date(iso);
      const day = String(d.getDate()).padStart(2, "0");
      const month = String(d.getMonth() + 1).padStart(2, "0");
      return `${day}/${month}`;
    } catch {
      return "";
    }
  };

  const handleToggleMonthlyPayout = async (emp: any, amount: number) => {
    const monthKey = getActivePayrollMonthKey();
    const [yStr, mStr] = monthKey.split("-");
    const monthLabel = mStr && yStr ? `${mStr}/${yStr}` : monthKey;
    const currentMonthMap = monthlyPayrollPayouts[monthKey] || {};
    const existing = currentMonthMap[emp.userId];
    const isCurrentlyPaid = !!existing?.paid;

    if (isCurrentlyPaid) {
      if (!confirm(`Hủy trạng thái đã lĩnh lương tháng ${monthLabel} của nhân viên ${emp.fullName}?`)) {
        return;
      }
    }

    setPayrollPayoutSavingUserId(emp.userId);
    setPayrollPayoutMsg(null);

    const nextMonthMap = { ...currentMonthMap };
    if (isCurrentlyPaid) {
      delete nextMonthMap[emp.userId];
    } else {
      nextMonthMap[emp.userId] = {
        paid: true,
        paidAt: new Date().toISOString(),
        amount: Math.round(amount || 0),
        paidBy: activeStaff?.name || "Admin",
        userName: emp.fullName || ""
      };
    }

    const nextAll = {
      ...monthlyPayrollPayouts,
      [monthKey]: nextMonthMap
    };

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${activeLocation?.id || "govap-branch"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          {
            configKey: "MonthlyPayrollPayouts",
            configValue: JSON.stringify(nextAll),
            description: "Trạng thái đã lĩnh lương theo từng tháng của nhân viên (JSON)"
          }
        ])
      });

      if (res.ok) {
        setMonthlyPayrollPayouts(nextAll);
        setPayrollPayoutMsg(
          isCurrentlyPaid
            ? `Đã hủy đánh dấu lĩnh lương T${monthLabel}: ${emp.fullName}`
            : `✓ Đã ghi nhận lĩnh lương T${monthLabel}: ${emp.fullName}`
        );
        setTimeout(() => setPayrollPayoutMsg(null), 3000);
      } else {
        alert("Lưu trạng thái lĩnh lương thất bại! Vui lòng thử lại.");
      }
    } catch (err) {
      console.error("Lỗi lưu trạng thái lĩnh lương:", err);
      alert("Lỗi kết nối khi lưu trạng thái lĩnh lương!");
    } finally {
      setPayrollPayoutSavingUserId(null);
    }
  };

  const handleDropPayrollStaff = (sourceUserId: string, targetUserId: string) => {
    setDraggedPayrollUserId(null);
    setDragOverPayrollUserId(null);
    if (!sourceUserId || !targetUserId || sourceUserId === targetUserId) return;
    const fromIdx = payrollList.findIndex((item: any) => item.userId === sourceUserId);
    const toIdx = payrollList.findIndex((item: any) => item.userId === targetUserId);
    if (fromIdx === -1 || toIdx === -1) return;
    const nextList = [...payrollList];
    const [moved] = nextList.splice(fromIdx, 1);
    nextList.splice(toIdx, 0, moved);
    setPayrollList(nextList);
    savePayrollStaffOrder(nextList);
  };

  const openPayrollReorderModal = () => {
    setReorderDraftList([...payrollList]);
    setTouchDragIdx(null);
    setTouchOverIdx(null);
    setShowPayrollReorderModal(true);
  };

  const moveDraftPayrollStaff = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= reorderDraftList.length || toIdx >= reorderDraftList.length) return;
    setReorderDraftList(prev => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const handleSaveReorderModal = async () => {
    setPayrollList(reorderDraftList);
    await savePayrollStaffOrder(reorderDraftList);
    setShowPayrollReorderModal(false);
  };

  const recentPayrollMonths = (() => {
    const list: Array<{ value: string; label: string }> = [];
    const now = new Date();
    for (let i = 0; i < 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      list.push({
        value: `${y}-${m}`,
        label: i === 0 ? `Tháng ${m}/${y} (Tháng này)` : i === 1 ? `Tháng ${m}/${y} (Tháng trước)` : `Tháng ${m}/${y}`
      });
    }
    return list;
  })();

  const handleSelectPayrollMonth = (monthStr: string) => {
    setPayrollSelectedMonth(monthStr);
    if (!monthStr) return;
    const [yStr, mStr] = monthStr.split("-");
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    if (!y || !m) return;
    const lastDayNum = new Date(y, m, 0).getDate();
    const fromStr = `${yStr}-${mStr}-01`;
    const toStr = `${yStr}-${mStr}-${String(lastDayNum).padStart(2, "0")}`;
    setPayrollFromDate(fromStr);
    setPayrollToDate(toStr);
    fetchPayrollData(fromStr, toStr);
  };

  const handleSaveHrmConfigs = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${activeLocation?.id || "govap-branch"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          { configKey: "LatePenaltyStartMinutes", configValue: latePenaltyStartMinutes },
          { configKey: "LatePenaltyBaseAmount", configValue: latePenaltyBaseAmount },
          { configKey: "LatePenaltyIntervalMinutes", configValue: latePenaltyIntervalMinutes },
          { configKey: "LatePenaltyMultiplier", configValue: latePenaltyMultiplier },
          { configKey: "LatePenaltyMaxAmount", configValue: latePenaltyMaxAmount },
          { configKey: "HolidayMultiplier", configValue: holidayMultiplier },
          { configKey: "SecurityAllowancePerHour", configValue: securityAllowancePerHour },
          { configKey: "NightAllowancePerHour", configValue: nightAllowancePerHour },
          { configKey: "GpsLatitude", configValue: gpsLatitude },
          { configKey: "GpsLongitude", configValue: gpsLongitude },
          { configKey: "GpsRadius", configValue: gpsRadius }
        ])
      });
      if (res.ok) {
        alert("Cập nhật cấu hình tính lương thành công!");
        fetchHrmConfigs();
      } else {
        alert("Không thể cập nhật cấu hình!");
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối khi cập nhật cấu hình!");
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
          phoneNumber: currentUserPhone,
          oldPin: oldPin,
          newPin: newPin,
          locationId: activeLocation?.id || "govap-branch" // Staff-per-Branch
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

  const handleAddressSearch = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!addressSearchQuery.trim()) return;
    setSearchLoading(true);
    try {
      const res = await fetch(`/proxy/nominatim/search?format=json&q=${encodeURIComponent(addressSearchQuery)}&limit=1`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.length > 0) {
          const first = data[0];
          const lat = parseFloat(first.lat);
          const lon = parseFloat(first.lon);
          setGpsLatitude(lat.toFixed(6));
          setGpsLongitude(lon.toFixed(6));
          if (markerRef.current) markerRef.current.setLatLng([lat, lon]);
          if (circleRef.current) circleRef.current.setLatLng([lat, lon]);
          if (mapRef.current) {
            mapRef.current.setView([lat, lon], 16);
          }
        } else {
          alert("Không tìm thấy địa chỉ này. Vui lòng nhập chi tiết hơn!");
        }
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi khi kết nối dịch vụ bản đồ!");
    } finally {
      setSearchLoading(false);
    }
  };

  const handleGetCurrentLocation = (e: React.MouseEvent) => {
    e.preventDefault();
    if (typeof window === "undefined" || !navigator.geolocation) {
      alert("Trình duyệt của bạn không hỗ trợ định vị GPS!");
      return;
    }

    const successCallback = (position: any) => {
      const lat = position.coords.latitude;
      const lon = position.coords.longitude;
      setGpsLatitude(lat.toFixed(6));
      setGpsLongitude(lon.toFixed(6));
      if (markerRef.current) markerRef.current.setLatLng([lat, lon]);
      if (circleRef.current) circleRef.current.setLatLng([lat, lon]);
      if (mapRef.current) {
        mapRef.current.setView([lat, lon], 16);
      }
      fetchAddressFromCoords(lat.toFixed(6), lon.toFixed(6));
      alert("Đã lấy vị trí hiện tại thành công!");
    };

    const errorCallback = (error: any) => {
      console.warn("High accuracy geolocation failed, trying fallback...", error);
      // Fallback: try with enableHighAccuracy: false
      navigator.geolocation.getCurrentPosition(
        successCallback,
        (fallbackError) => {
          console.error("Fallback geolocation also failed:", fallbackError);
          if (fallbackError.code === 1) {
            alert("Trình duyệt từ chối quyền truy cập GPS. Vui lòng cấp quyền ở thanh địa chỉ!");
          } else if (fallbackError.code === 2) {
            alert("Vị trí không khả dụng. Trình duyệt PC (cắm dây LAN) không có Wi-Fi/GPS có thể gặp lỗi này. Bạn có thể kéo thả ghim trên bản đồ để chọn thủ công nhé!");
          } else if (fallbackError.code === 3) {
            alert("Yêu cầu lấy vị trí hết thời gian chờ (Timeout). Bạn hãy thử lại hoặc kéo thả ghim trên bản đồ nhé!");
          } else {
            alert("Không thể định vị tự động. Vui lòng kéo thả ghim trên bản đồ để chọn tọa độ quán nhé!");
          }
        },
        { enableHighAccuracy: false, timeout: 15000 }
      );
    };

    navigator.geolocation.getCurrentPosition(
      successCallback,
      errorCallback,
      { enableHighAccuracy: true, timeout: 5000 }
    );
  };

  const handleAddDetailedHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHolidayDate || !newHolidayNote.trim()) {
      alert("Vui lòng nhập ngày và ghi chú ngày lễ!");
      return;
    }
    const updated = [
      ...detailedHolidaysList,
      {
        Date: newHolidayDate,
        Note: newHolidayNote.trim(),
        Multiplier: parseFloat(newHolidayMultiplier) || 2.0,
        FlatBonus: parseFloat(newHolidayFlatBonus) || 0
      }
    ];
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${activeLocation?.id || "govap-branch"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          { configKey: "Holidays_Detailed", configValue: JSON.stringify(updated), description: "Danh sách ngày lễ chi tiết có ghi chú (JSON)" }
        ])
      });
      if (res.ok) {
        alert("Thêm ngày lễ thành công!");
        setNewHolidayDate("");
        setNewHolidayNote("");
        setNewHolidayMultiplier("2.0");
        setNewHolidayFlatBonus("0");
        fetchHrmConfigs();
        fetchPayrollData();
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối!");
    }
  };

  const handleDeleteDetailedHoliday = async (holidayIndex: number) => {
    if (!confirm("Bạn có chắc muốn xóa ngày lễ này?")) return;
    const updated = detailedHolidaysList.filter((_, idx) => idx !== holidayIndex);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${activeLocation?.id || "govap-branch"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          { configKey: "Holidays_Detailed", configValue: JSON.stringify(updated), description: "Danh sách ngày lễ chi tiết có ghi chú (JSON)" }
        ])
      });
      if (res.ok) {
        alert("Xóa ngày lễ thành công!");
        fetchHrmConfigs();
        fetchPayrollData();
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối!");
    }
  };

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

  const subtractOneDay = (dateStr: string) => {
    const d = new Date(dateStr + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().split("T")[0];
  };

  const buildUpdatedWagePeriods = (
    currentList: any[],
    staffId: string,
    staffName: string,
    oldWage: number,
    newWage: number,
    fromDate: string,
    toDate: string | null,
    note: string,
    editingId: string | null = null
  ) => {
    const prevDay = subtractOneDay(fromDate);
    if (editingId) {
      return currentList.map((item: any) =>
        item.id === editingId
          ? {
              ...item,
              employeeId: staffId,
              employeeName: staffName || item.employeeName,
              hourlyWage: newWage,
              fromDate,
              toDate: toDate || null,
              note: note.trim()
            }
          : item
      );
    }

    let nextList = [...currentList];
    const staffPeriods = nextList.filter((p: any) => p.employeeId === staffId);

    // Nếu tạo mốc liên tục (thay thế lương cho tới lần cập nhật tiếp theo)
    if (!toDate) {
      // Tự động đóng các mốc vô thời hạn cũ có ngày bắt đầu nhỏ hơn ngày áp dụng mới
      nextList = nextList.map((p: any) => {
        if (p.employeeId === staffId && !p.toDate && p.fromDate && p.fromDate < fromDate) {
          return { ...p, toDate: prevDay };
        }
        return p;
      });

      // Nếu nhân viên chưa từng có mốc lương nào trước ngày áp dụng mới, tự động lưu lại mức lương cũ cho các ca trước đó
      const hasPriorPeriod = staffPeriods.some((p: any) => p.fromDate && p.fromDate < fromDate);
      if (!hasPriorPeriod && oldWage > 0 && oldWage !== newWage) {
        nextList.push({
          id: "wp-base-" + Date.now(),
          employeeId: staffId,
          employeeName: staffName,
          hourlyWage: oldWage,
          fromDate: "2020-01-01",
          toDate: prevDay,
          note: "Mức lương trước điều chỉnh",
          createdAt: new Date(Date.now() - 1000).toISOString()
        });
      }
    }

    const newEntry = {
      id: "wp-" + Date.now(),
      employeeId: staffId,
      employeeName: staffName,
      hourlyWage: newWage,
      fromDate,
      toDate: toDate || null,
      note: note.trim(),
      createdAt: new Date().toISOString()
    };

    return [newEntry, ...nextList];
  };

  const saveWagePeriodsConfig = async (updated: any[]) => {
    const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${activeLocation?.id || "govap-branch"}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify([
        { configKey: "StaffWagePeriods", configValue: JSON.stringify(updated), description: "Lịch sử mức lương theo từng thời kỳ của nhân viên (JSON)" }
      ])
    });
    return res.ok;
  };

  const handleSaveWagePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wageStaffId) {
      alert("Vui lòng chọn nhân viên!");
      return;
    }
    const wageNum = parseFloat(wageAmount);
    if (isNaN(wageNum) || wageNum <= 0) {
      alert("Vui lòng nhập mức lương hợp lệ!");
      return;
    }
    if (!wageFromDate) {
      alert("Vui lòng chọn ngày bắt đầu áp dụng!");
      return;
    }
    const effectiveToDate = wageMode === "range" ? (wageToDate || null) : null;
    if (wageMode === "range" && !effectiveToDate) {
      alert("Vui lòng chọn ngày kết thúc cho giai đoạn áp dụng!");
      return;
    }
    if (effectiveToDate && effectiveToDate < wageFromDate) {
      alert("Ngày kết thúc không thể nhỏ hơn ngày bắt đầu!");
      return;
    }

    const staffObj = staffList.find((u: any) => u.id === wageStaffId);
    const staffName = staffObj ? staffObj.fullName : "";
    const oldWage = staffObj ? (Number(staffObj.hourlyWage) || 25000) : 25000;

    const updated = buildUpdatedWagePeriods(
      staffWagePeriodsList,
      wageStaffId,
      staffName,
      oldWage,
      wageNum,
      wageFromDate,
      effectiveToDate,
      wageNote,
      editingWageId
    );

    try {
      const ok = await saveWagePeriodsConfig(updated);
      if (ok) {
        // Nếu là mốc thay đổi liên tục có hiệu lực từ hôm nay trở về trước, đồng bộ mức lương hiển thị mặc định của nhân viên
        if (!effectiveToDate && wageFromDate <= getVnTodayStr() && staffObj) {
          await fetch(`${getApiBaseUrl()}/api/auth/staff/update`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: staffObj.id,
              fullName: staffObj.fullName,
              phoneNumber: staffObj.phoneNumber || staffObj.phone || "",
              hourlyWage: wageNum
            })
          });
          fetchStaff();
        }
        alert(editingWageId ? "Cập nhật thời kỳ lương thành công!" : "Lưu điều chỉnh lương thành công!");
        setWageStaffId("");
        setWageAmount("");
        setWageMode("continuous");
        setWageFromDate(getVnTodayStr());
        setWageToDate("");
        setWageNote("");
        setEditingWageId(null);
        fetchHrmConfigs();
        fetchPayrollData();
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối khi lưu thời kỳ lương!");
    }
  };

  const handleDeleteWagePeriod = async (wagePeriodId: string) => {
    if (!confirm("Bạn có chắc chắn muốn xóa mốc thời kỳ lương này?")) return;
    const updated = staffWagePeriodsList.filter((item: any) => item.id !== wagePeriodId);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${activeLocation?.id || "govap-branch"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          { configKey: "StaffWagePeriods", configValue: JSON.stringify(updated), description: "Lịch sử mức lương theo từng thời kỳ của nhân viên (JSON)" }
        ])
      });
      if (res.ok) {
        alert("Đã xóa thời kỳ lương!");
        fetchHrmConfigs();
        fetchPayrollData();
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối khi xóa thời kỳ lương!");
    }
  };

  const handleEditWagePeriod = (item: any) => {
    setEditingWageId(item.id);
    setWageStaffId(item.employeeId);
    setWageAmount(String(item.hourlyWage));
    setWageMode(item.toDate ? "range" : "continuous");
    setWageFromDate(item.fromDate || getVnTodayStr());
    setWageToDate(item.toDate || "");
    setWageNote(item.note || "");
  };

  const handleCancelEditWage = () => {
    setEditingWageId(null);
    setWageStaffId("");
    setWageAmount("");
    setWageMode("continuous");
    setWageFromDate(getVnTodayStr());
    setWageToDate("");
    setWageNote("");
  };

  const handleAddAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdjEmployeeId) {
      alert("Vui lòng chọn nhân viên!");
      return;
    }
    if (!newAdjNote.trim()) {
      alert("Vui lòng điền ghi chú lý do!");
      return;
    }

    const emp = staffList.find((s: any) => s.id === newAdjEmployeeId);
    const empName = emp ? emp.fullName : "Nhân viên";

    const qty = parseFloat(newAdjQuantity) || 1;
    const price = parseFloat(newAdjAmountPerUnit) || 0;
    const totalAmt = newAdjUnit === "co_dinh" ? price : qty * price;

    const newAdjId = editingAdjId || (editingAdjIndex !== null && adjustmentsList[editingAdjIndex]?.Id) || `adj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const newAdj: any = {
      Id: newAdjId,
      EmployeeId: newAdjEmployeeId,
      EmployeeName: empName,
      Type: newAdjType,
      Unit: newAdjUnit,
      Quantity: qty,
      AmountPerUnit: price,
      Amount: totalAmt,
      Date: newAdjDate,
      Note: newAdjNote.trim()
    };
    if (editingAutoKey) {
      newAdj.IsAutoOverride = true;
      newAdj.OverrideKey = editingAutoKey;
      newAdj.AutoKey = editingAutoKey;
      const parts = editingAutoKey.split("_");
      if (parts.length >= 3) {
        newAdj.AutoRef = `LATE_${parts[0]}_${parts[1]}_${parts[2]}`;
      }
    }

    let updated = [...adjustmentsList];
    let foundIndex = -1;
    if (editingAdjId) {
      foundIndex = updated.findIndex((a: any) => (a.Id || a.id) === editingAdjId);
    }
    if (foundIndex === -1 && editingAutoKey) {
      foundIndex = updated.findIndex((a: any) => a.IsAutoOverride && (a.OverrideKey === editingAutoKey || a.AutoKey === editingAutoKey));
    }
    if (foundIndex === -1 && editingAdjIndex !== null && editingAdjIndex >= 0 && editingAdjIndex < updated.length) {
      foundIndex = editingAdjIndex;
    }

    if (foundIndex !== -1) {
      const existing = updated[foundIndex];
      if (existing && existing.IsAutoOverride) {
        newAdj.IsAutoOverride = true;
        newAdj.OverrideKey = existing.OverrideKey || editingAutoKey;
        newAdj.AutoKey = existing.AutoKey || existing.OverrideKey || editingAutoKey;
        newAdj.AutoRef = existing.AutoRef || (editingAutoKey ? `LATE_${editingAutoKey.split("_")[0]}_${editingAutoKey.split("_")[1]}_${editingAutoKey.split("_")[2]}` : undefined);
      }
      newAdj.Id = existing?.Id || existing?.id || newAdjId;
      updated[foundIndex] = newAdj;
    } else {
      updated.push(newAdj);
    }

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${activeLocation?.id || "govap-branch"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          { configKey: "Adjustments", configValue: JSON.stringify(updated), description: "Danh sách thưởng phạt riêng của nhân viên (JSON)" }
        ])
      });
      if (res.ok) {
        alert(editingAdjIndex !== null || editingAdjId !== null || editingAutoKey !== null ? "Cập nhật khoản thưởng/phạt thành công!" : "Thêm khoản thưởng/phạt thành công!");
        setAdjustmentsList(updated);
        setNewAdjNote("");
        setEditingAdjIndex(null);
        setEditingAdjId(null);
        setEditingAutoKey(null);
        setSelectedAdjGroup(null);
        setNewAdjDate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
        fetchHrmConfigs();
        fetchPayrollData();
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối!");
    }
  };

  const handleDeleteAdjustment = async (target: any, fallbackIndex?: number) => {
    if (!confirm("Bạn có chắc muốn xóa khoản thưởng/phạt này?")) return;

    const targetId = typeof target === "object" ? (target.Id || target.id) : (typeof target === "string" ? target : null);
    const targetIdx = typeof target === "number" ? target : fallbackIndex;

    const updated = adjustmentsList.filter((a: any, idx: number) => {
      if (targetId && (a.Id || a.id)) {
        return (a.Id || a.id) !== targetId;
      }
      if (targetIdx !== undefined && targetIdx !== null && targetIdx >= 0) {
        return idx !== targetIdx;
      }
      if (typeof target === "object") {
        return !(a.EmployeeId === target.EmployeeId && a.Date === target.Date && a.Note === target.Note);
      }
      return true;
    });

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${activeLocation?.id || "govap-branch"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          { configKey: "Adjustments", configValue: JSON.stringify(updated), description: "Danh sách thưởng phạt riêng của nhân viên (JSON)" }
        ])
      });
      if (res.ok) {
        alert("Xóa khoản thưởng/phạt thành công!");
        setAdjustmentsList(updated);
        setSelectedAdjGroup(null);
        fetchHrmConfigs();
        fetchPayrollData();
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối!");
    }
  };

  const handleToggleRegGate = async () => {
    const nextState = !isRegGateLocked;
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${activeLocation?.id || "govap-branch"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          { configKey: "ShiftRegistrationLocked", configValue: String(nextState) }
        ])
      });
      if (res.ok) {
        setIsRegGateLocked(nextState);
        alert(nextState ? "Đã khóa cổng đăng ký ca rảnh của nhân viên!" : "Đã mở cổng đăng ký ca rảnh cho nhân viên!");
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối khi thay đổi trạng thái cổng!");
    }
  };
  const fetchSkills = async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/skills`);
      if (res.ok) {
        const data = await res.json();
        setSkillsList(data);
      }
    } catch (err) {
      console.error("Failed to fetch skills:", err);
    }
  };

  const handleCreateSkillInline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSkillInput.trim()) return;
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/skills`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newSkillInput.trim() })
      });
      const data = await res.json();
      if (res.ok) {
        setSkillsList(prev => [...prev, data.skill]);
        setSelectedNewStaffSkills(prev => [...prev, data.skill.id]);
        setSelectedEditStaffSkills(prev => [...prev, data.skill.id]);
        setNewSkillInput("");
      } else {
        alert(data.message || "Tạo kỹ năng thất bại!");
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối khi tạo kỹ năng!");
    }
  };

  React.useEffect(() => {
    if (page === "staff") {
      fetchStaff();
      fetchSkills();
    } else if (page === "adjustments") {
      fetchHrmConfigs();
      fetchStaff();
      fetchPayrollData();
    } else if (page === "schedule") {
      fetchHrmConfigs();
      fetchAvailabilities();
      fetchOfficialSchedules();
      fetchStaff();
      fetchSkills();
    } else if (page === "payroll") {
      fetchPayrollData();
    } else if (page === "config") {
      fetchHrmConfigs();
      fetchStaff();
    }
  }, [page, activeLocation?.id]);

  const handleRegisterStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaffPhone.trim() || !newStaffName.trim()) {
      alert("Vui lòng nhập đầy đủ Số điện thoại và Họ tên!");
      return;
    }
    setStaffLoading(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/staff/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumber: newStaffPhone.trim(),
          fullName: newStaffName.trim(),
          roleId: Number(newStaffRole),
          locationId: activeLocation?.id || "govap-branch",
          hourlyWage: Number(newStaffWage || 25000),
          skillIds: selectedNewStaffSkills
        })
      });
      const data = await res.json();
      if (res.ok) {
        alert("Đăng ký nhân sự thành công!");
        setNewStaffPhone("");
        setNewStaffName("");
        setNewStaffWage("25000");
        setSelectedNewStaffSkills([]);
        fetchStaff();
      } else {
        alert(data.message || "Đăng ký nhân sự thất bại!");
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối máy chủ khi đăng ký nhân sự!");
    } finally {
      setStaffLoading(false);
    }
  };

  const handleSaveStaffProfilePerms = async () => {
    setSavingProfilePerms(true);
    setProfilePermsSavedMsg(null);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${activeLocation?.id || "govap-branch"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          {
            configKey: "StaffProfileEditPermissions",
            configValue: JSON.stringify(staffProfileEditPerms),
            description: "Quyền nhân viên tự chỉnh sửa thông tin trên trang Hồ sơ cá nhân",
          },
        ]),
      });
      if (res.ok) {
        setProfilePermsSavedMsg("Đã lưu quyền chỉnh sửa hồ sơ cho nhân viên chi nhánh!");
        setTimeout(() => setProfilePermsSavedMsg(null), 3500);
        fetchHrmConfigs();
      } else {
        alert("Lưu cấu hình quyền chỉnh sửa hồ sơ thất bại!");
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối khi lưu quyền chỉnh sửa hồ sơ!");
    } finally {
      setSavingProfilePerms(false);
    }
  };

  const handleUpdateStaff = async (staffId: string) => {
    if (!editStaffName.trim() || !editStaffPhone.trim() || !editStaffWage) {
      alert("Vui lòng nhập đầy đủ thông tin!");
      return;
    }
    if (!editStaffResetPin && editStaffNewPin.trim() && (editStaffNewPin.trim().length !== 6 || isNaN(Number(editStaffNewPin.trim())))) {
      alert("Mã PIN mới phải gồm đúng 6 chữ số!");
      return;
    }
    const staffObj = staffList.find((u: any) => u.id === staffId);
    const oldWage = staffObj ? (Number(staffObj.hourlyWage) || 25000) : 25000;
    const newWage = Number(editStaffWage);
    const effectiveDate = editStaffWageEffectiveDate || getVnTodayStr();

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/staff/update`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: staffId,
          fullName: editStaffName.trim(),
          phoneNumber: editStaffPhone.trim(),
          hourlyWage: newWage,
          skillIds: selectedEditStaffSkills,
          newPin: !editStaffResetPin && editStaffNewPin.trim() ? editStaffNewPin.trim() : undefined,
          resetPin: editStaffResetPin ? true : undefined,
        })
      });
      const data = await res.json();
      if (res.ok) {
        if (!isNaN(newWage) && newWage > 0 && newWage !== oldWage) {
          const updatedPeriods = buildUpdatedWagePeriods(
            staffWagePeriodsList,
            staffId,
            editStaffName.trim(),
            oldWage,
            newWage,
            effectiveDate,
            null,
            "Điều chỉnh lương từ trang Nhân viên"
          );
          await saveWagePeriodsConfig(updatedPeriods);
          fetchHrmConfigs();
          fetchPayrollData();
        }
        alert("Cập nhật thông tin nhân viên thành công!");
        setEditingStaffId(null);
        setEditStaffNewPin("");
        setEditStaffResetPin(false);
        setSelectedEditStaffSkills([]);
        fetchStaff();
      } else {
        alert(data.message || "Cập nhật thất bại!");
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối khi cập nhật thông tin nhân viên!");
    }
  };

  const handleSetResigned = async (staffId: string) => {
    if (!confirm("Bạn có chắc chắn muốn cho nhân viên này nghỉ việc? Nhân viên sẽ bị ẩn khỏi danh sách và bảng lương.")) {
      return;
    }
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/staff/update`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: staffId,
          isDeleted: true
        })
      });
      const data = await res.json();
      if (res.ok) {
        alert("Đã cập nhật trạng thái nghỉ việc!");
        setEditingStaffId(null);
        fetchStaff();
      } else {
        alert(data.message || "Thao tác thất bại!");
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối!");
    }
  };

  const menuItems = [
    { key: "dashboard", icon: LayoutDashboard, label: "Tổng quan" },
    { key: "scanqr", icon: ScanLine, label: "Quét QR" },
    { key: "staff", icon: Users, label: "Nhân viên" },
    { key: "adjustments", icon: DollarSign, label: "Tính lương" },
    { key: "promos", icon: Megaphone, label: "Khuyến mãi" },
    { key: "schedule", icon: Calendar, label: "Lịch trực" },
    { key: "requests", icon: FileCheck, label: "Duyệt đơn" },
    { key: "feedback", icon: MessageSquare, label: "Ý kiến góp ý" },
    { key: "config", icon: Settings, label: "Cấu hình" },
  ];

  const getAvatarBg = (name: string) => {
    return "bg-[#FAF9F6] text-[#4B3621] border-gray-200/80";
  };

  const getInitials = (name: string) => {
    if (!name) return "AD";
    const parts = name.trim().split(" ");
    if (parts.length >= 2) return `${parts[parts.length - 2][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  // === DASHBOARD ===
  const DashView = () => {
    const totalCust = customers?.length || 0;
    const totalPts = customers?.reduce((s: number, c: any) => s + c.points, 0) || 0;
    const pendingReqs = requests?.filter((r: any) => r.type === "leave" && r.status === "pending").length || 0;
    const totalShifts = shifts?.length || 0;

    const kpis = [
      { label: "Tổng Khách Hàng", value: totalCust, icon: Users, subText: "+4.2% so với tháng trước", subClass: "text-emerald-600" },
      { label: "Tổng Điểm Tích Lũy", value: totalPts, icon: TrendingUp, subText: "+8.5% so với tháng trước", subClass: "text-emerald-600" },
      { label: "Đơn Nghỉ Chờ Duyệt", value: pendingReqs, icon: FileCheck, subText: "Đơn nghỉ phép cần xử lý", subClass: pendingReqs > 0 ? "text-[#7A2F1E]" : "text-gray-400" },
      { label: "Số Ca Trực Tuần", value: totalShifts, icon: Calendar, subText: "Đã phân bổ ca trực", subClass: "text-gray-400" },
    ];

    return (
      <div className="space-y-6 anim-fadeUp text-[#4B3621]">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-gray-100 pb-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[#4B3621]">
              Tổng quan vận hành
            </h2>
            <p className="text-xs text-[#7c4831]/80 mt-1">
              Chuỗi: {activeBrand ? activeBrand.name.split(" - ")[0] : "The Moods"} • Chi nhánh: {activeLocation ? (activeLocation.name.split(" - ")[1] || activeLocation.name) : "Toàn hệ thống"}
            </p>
          </div>
          <div className="flex items-center gap-2 bg-[#FAF9F6] border border-gray-100 py-1 px-3 rounded-full text-[10px] font-semibold text-[#4B3621]/80 shrink-0">
            <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
            Trạng thái: Hoạt động bình thường
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {kpis.map((k, i) => (
            <div key={i} className="card border border-gray-100">
              <div className="flex justify-between items-start mb-3">
                <span className="w-8 h-8 rounded-lg bg-[#FAF9F6] border border-gray-100 flex items-center justify-center">
                  <k.icon size={14} className="text-[#7c4831]" />
                </span>
                <span className="text-[9px] font-semibold text-[#7c4831]/60">Số liệu</span>
              </div>
              <p className="text-xl  font-bold text-[#4B3621] tracking-tight">{k.value.toLocaleString("vi-VN")}</p>
              <p className="text-xs font-semibold text-[#4B3621] mt-1">{k.label}</p>
              <p className={`text-[9px] font-medium mt-1 ${k.subClass}`}>{k.subText}</p>
            </div>
          ))}
        </div>

        {/* Grid Logs + Heatmap */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Logs */}
          <div className="card space-y-4 flex flex-col justify-between border border-gray-100">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3.5 text-[#7c4831]">
                <Clock size={14} className="text-[#7c4831]" /> Nhật ký hoạt động
              </h3>
              <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1 mt-3">
                {(logs || []).slice(-8).reverse().map((l: any) => (
                  <div key={l.id} className="p-3 rounded-xl bg-[#FAF9F6] border border-gray-100 text-xs flex gap-3 items-start transition-all hover:bg-white hover:border-gray-200">
                    <div className={`w-7 h-7 rounded-full border flex items-center justify-center shrink-0 font-bold text-[9px] ${getAvatarBg(l.staffName)}`}>
                      {getInitials(l.staffName)}
                    </div>
                    <div className="flex-grow font-semibold">
                      <div className="flex justify-between items-start gap-2">
                        <span className="text-[#4B3621]/90 leading-relaxed text-xs">{l.description}</span>
                        <span className="pill bg-[#FAF3E0] text-[#7c4831] text-[8px] font-semibold shrink-0 border border-[#7c4831]/10">{l.action}</span>
                      </div>
                      <p className="text-[#7c4831]/60 mt-1 text-[9px] font-medium">{l.staffName} • {l.time}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Heatmap */}
          <div className="card space-y-4 flex flex-col justify-between border border-gray-100">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3.5 text-[#7c4831]">
                <TrendingUp size={14} className="text-[#7c4831]" /> Mật độ giao dịch trong tuần
              </h3>
              <p className="text-xs text-[#4B3621]/80 leading-relaxed mt-2.5">
                Thống kê lượng giao dịch tích điểm của khách hàng tại chi nhánh theo khung giờ trong tuần.
              </p>

              <div className="grid grid-cols-7 gap-2.5 pt-3.5">
                {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((d, i) => {
                  const intensity = [0.25, 0.5, 0.85, 0.4, 0.65, 1.0, 0.45][i];
                  return (
                    <div key={d} className="text-center">
                      <div
                        className="w-full aspect-square rounded-lg border border-gray-100 transition-all duration-300 hover:scale-105"
                        style={{ background: `rgba(127, 85, 57, ${intensity * 0.9})` }}
                      />
                      <span className="text-[9px] font-semibold text-[#7c4831] mt-2 block">{d}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-gray-100 pt-3">
              <div className="flex justify-end gap-2.5 text-[8px] font-semibold text-[#7c4831]/60 uppercase tracking-widest">
                <span>Thưa thớt</span>
                <div className="w-16 h-1.5 bg-gradient-to-r from-[#FAF9F6] to-[#7c4831] border border-gray-100 rounded-full" />
                <span>Đông đúc</span>
              </div>
            </div>
          </div>
        </div>

        {/* === NOTE GỢI NHÂN VIÊN === */}
        <div className="card space-y-4 border border-[#7c4831]/15 bg-gradient-to-br from-[#FEF3C7]/40 to-white">
          <div className="flex items-center justify-between border-b border-[#7c4831]/10 pb-3">
            <div className="flex items-center gap-2">
              <span className="text-xl">📋</span>
              <div>
                <h3 className="text-sm font-extrabold text-[#7c4831] uppercase tracking-wide leading-none">Note gởi Nhân Viên</h3>
                <p className="text-[10px] text-[#7c4831]/60 font-semibold mt-0.5">Nhẫn tin nội bộ — hiển thị trên trang Hồ sơ của nhân viên</p>
              </div>
            </div>
            {managerNoteSaved && (
              <span className="pill pill-green border text-[10px] font-bold animate-fadeIn">✓ Đã lưu</span>
            )}
          </div>
          <textarea
            value={managerNote}
            onChange={e => setManagerNote(e.target.value)}
            placeholder="Nhập nội dung nhắc nhở, thông báo nội bộ gửi tới nhân viên..."
            className="input w-full text-sm font-semibold resize-none"
            rows={4}
            id="admin-manager-note"
          />
          <button
            type="button"
            onClick={handleSaveManagerNote}
            className="btn btn-primary py-2.5 text-sm font-bold flex items-center gap-2"
          >
            💾 Lưu & Gửi cho nhân viên
          </button>
        </div>
      </div>
    );
  };

  // === PROMOS ===
  const PromosView = () => (
    <div className="space-y-6 anim-fadeUp text-[#4B3621]">
      <div className="border-b border-gray-200/50 pb-4">
        <h2 className="text-2xl font-black uppercase tracking-tight text-[#7c4831]">Khuyến Mãi & Bản Tin</h2>
        <p className="text-xs font-bold text-[#7c4831]/60 uppercase mt-0.5">Tạo các bài viết ưu đãi mới nhất trên thiết bị khách hàng</p>
      </div>

      <form onSubmit={e => { e.preventDefault(); if (!promoTitle) return; addPromotion(promoTitle, promoDesc, promoImg, promoExpiry || undefined); alert("Đăng tải chiến dịch khuyến mãi thành công!"); setPromoTitle(""); setPromoDesc(""); setPromoExpiry(""); }} className="card space-y-4">
        <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
          <Plus size={16} className="text-[#7c4831]" /> Tạo Chương Trình Mới
        </h3>
        <div className="space-y-3.5">
          <input type="text" placeholder="Tiêu đề chương trình ưu đãi *" required value={promoTitle} onChange={e => setPromoTitle(e.target.value)} className="input w-full text-sm font-semibold" id="promo-title" />
          <textarea placeholder="Mô tả nội dung chương trình khuyến mãi chi tiết..." value={promoDesc} onChange={e => setPromoDesc(e.target.value)} className="input w-full text-sm resize-none font-semibold" rows={3} id="promo-desc" />
          <input type="url" placeholder="Đường dẫn hình ảnh quảng cáo (URL)" value={promoImg} onChange={e => setPromoImg(e.target.value)} className="input w-full text-sm font-semibold" id="promo-img" />
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-[#7c4831] uppercase tracking-wider block">Thời hạn bài đăng (Tự động lưu trữ khi hết hạn)</label>
            <input type="date" value={promoExpiry} onChange={e => setPromoExpiry(e.target.value)} className="input w-full text-sm font-semibold" id="promo-expiry" />
          </div>
        </div>
        <button type="submit" className="btn btn-primary py-3 text-xs w-full sm:w-auto"><Megaphone size={14} /> Đăng chiến dịch</button>
      </form>

      <div className="space-y-4">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7c4831] pl-1">Các ưu đãi đang hiển thị</h3>
        {promotions?.map((p: any) => {
          const isExpired = p.expiryDate && new Date(p.expiryDate) < new Date();
          return (
            <div key={p.id} className="card flex flex-col sm:flex-row items-start justify-between gap-4 border border-gray-100/60 transition-all hover:border-gray-200">
              <div className="flex gap-4 items-start">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.image} alt={p.title} className="w-20 h-20 rounded-2xl object-cover shrink-0 shadow-sm border border-gray-100" />
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-extrabold uppercase text-[#4B3621]">{p.title}</h4>
                    {p.status === "archived" && <span className="pill pill-amber border text-[8px]">Đã lưu trữ</span>}
                    {isExpired && <span className="pill pill-red border text-[8px]">Hết hạn</span>}
                  </div>
                  <p className="text-xs text-[#4B3621]/80 font-medium leading-relaxed line-clamp-2">{p.description}</p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <span className="text-[9px] font-black text-gray-400 uppercase tracking-wider block">Ngày đăng: {p.date}</span>
                    {p.expiryDate && (
                      <span className="text-[9px] font-black text-amber-600 uppercase tracking-wider block">Hạn dùng: {p.expiryDate}</span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex gap-2 shrink-0 sm:self-center">
                {p.status !== "archived" && !isExpired && (
                  <button onClick={() => { archivePromotion(p.id); alert("Đã thu hồi bài viết thành công!"); }} className="btn btn-danger py-1.5 px-3 text-[10px] font-bold">Thu hồi</button>
                )}
                <button onClick={() => { if (confirm("Xác nhận xóa vĩnh viễn bài đăng này?")) { deletePromotion(p.id); } }} className="btn btn-ghost py-1.5 px-3 text-[10px] font-bold text-red-600 border-red-200 hover:bg-red-50">Xóa</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  // === SCHEDULE ===
  // === SCHEDULE ===
  const SchedView = () => {
    const staffOnly = staffList.filter((s: any) => s.roleId === 3);

    const getStaffSkill = (sIdx: number) => {
      const skills = ["Pha chế", "Phục vụ", "Thu ngân"];
      return skills[sIdx % 3];
    };

    const getStaffColor = (sIdx: number) => {
      const colors = [
        { bg: "bg-[#FFF9E6] border-[#F3D9A2] text-[#7C5A14]", bar: "bg-[#E6A23C]" },
        { bg: "bg-[#EBF8F2] border-[#A3E2C9] text-[#1D6F4E]", bar: "bg-[#2ECC71]" },
        { bg: "bg-[#ECF5FF] border-[#B3D8FF] text-[#1A569A]", bar: "bg-[#409EFF]" },
        { bg: "bg-[#FFF0F2] border-[#FFC2CC] text-[#B81D33]", bar: "bg-[#FF4949]" },
        { bg: "bg-[#F3E8FF] border-[#D8B4FE] text-[#6B21A8]", bar: "bg-[#A855F7]" },
        { bg: "bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]", bar: "bg-[#22C55E]" },
        { bg: "bg-[#E0F7FA] border-[#B2EBF2] text-[#006064]", bar: "bg-[#00BCD4]" }
      ];
      return colors[sIdx % colors.length];
    };

    const devAvailsList = availabilitiesList;
    const devOfficialSchedsList = officialSchedulesList.map((s: any) => {
      if (s.staffName) return s;
      const staff = staffOnly.find((st: any) => st.id === s.userId);
      return {
        ...s,
        staffName: staff ? staff.fullName : (s.user?.fullName || "Nhân viên")
      };
    });

    const handleQuickAssign = async (userId: string, date: string, startTime: string, endTime: string, isSecurity: boolean = false, isNightShift: boolean = false) => {
      try {
        const body = {
          userId,
          date,
          startTime,
          endTime,
          isSecurity,
          isNightShift,
          locationId: activeLocation?.id || "govap-branch"
        };
        const res = await fetch(`${getApiBaseUrl()}/api/attendance/schedules`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body)
        });
        if (res.ok) {
          alert("Xếp ca nhanh thành công!");
          fetchOfficialSchedules();
        } else {
          alert("Lỗi khi xếp ca nhanh!");
        }
      } catch (err) {
        console.error(err);
        alert("Lỗi mạng!");
      }
    };

    // States for REDESIGN




    // States for Cell Editing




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
      const labels = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ Nhật"];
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

    // Helper: Parse time string to float
    const parseTime = (t: string) => {
      if (!t) return 0;
      const parts = t.split(":");
      return parseFloat(parts[0]) + (parts[1] ? parseFloat(parts[1]) / 60 : 0);
    };

    // Helper: Get shift status color and description
    const getShiftStatus = (userId: string, date: string, sched: any) => {
      if (!sched) return { color: "gray", text: "OFF", label: "OFF", icon: "✓" };

      const avails = devAvailsList.filter((a: any) => a.userId === userId && a.date === date);
      if (avails.length === 0) {
        return { color: "red", text: "Ngoài thời gian đăng ký (Chưa đăng ký ca rảnh)", label: "Đỏ (Sai đăng ký)", icon: "⚠" };
      }

      const sStart = parseTime(sched.startTime);
      let sEnd = parseTime(sched.endTime);
      if (sEnd < sStart) sEnd += 24;

      for (const a of avails) {
        const aStart = parseTime(a.startTime);
        let aEnd = parseTime(a.endTime);
        if (aEnd < aStart) aEnd += 24;

        // Exact match
        if (Math.abs(sStart - aStart) < 0.05 && Math.abs(sEnd - aEnd) < 0.05) {
          return { color: "green", text: "Đúng với thời gian đăng ký", label: "Xanh (Khớp 100%)", icon: "✓" };
        }
        // Partial overlap / changed shift
        if (sStart >= aStart && sEnd <= aEnd) {
          return { color: "yellow", text: "Ca đã được thay đổi/thu nhỏ so với đăng ký", label: "Vàng (Thay đổi)", icon: "✎" };
        }
      }

      return { color: "red", text: "Xếp vào thời gian không đăng ký", label: "Đỏ (Sai đăng ký)", icon: "⚠" };
    };

    // KPI Calculations
    const weekScheds = devOfficialSchedsList.filter((s: any) => s.date >= weekDays[0].dateStr && s.date <= weekDays[6].dateStr);
    const totalStaff = staffOnly.length;
    const totalShifts = weekScheds.length;

    let greenShiftsCount = 0;
    let yellowShiftsCount = 0;
    let redShiftsCount = 0;

    weekScheds.forEach((sched: any) => {
      const status = getShiftStatus(sched.userId, sched.date, sched);
      if (status.color === "green") greenShiftsCount++;
      else if (status.color === "yellow") yellowShiftsCount++;
      else if (status.color === "red") redShiftsCount++;
    });

    // Handle Quick Save from Cell Dialog
    const handleQuickSaveCell = async () => {
      if (!editingCell) return;
      try {
        const { scheduleId, userId, date } = editingCell;

        // Find exact schedule by scheduleId when editing/deleting an existing shift
        const existing = scheduleId
          ? weekScheds.find((s: any) => s.id === scheduleId)
          : weekScheds.find((s: any) => s.userId === userId && s.date === date);

        if (cellIsOff) {
          // If marked OFF, delete existing schedule
          if (existing) {
            if (existing.clockedIn || existing.checkInTime) {
              if (!confirm("Ca trực này đã có dữ liệu chấm công! Bạn có chắc chắn muốn xóa ca trực và hủy dữ liệu chấm công liên quan không?")) {
                return;
              }
            }
            const res = await fetch(`${getApiBaseUrl()}/api/attendance/schedules/${existing.id}?force=true`, { method: "DELETE" });
            if (res.ok) {
              alert("Đã cập nhật: OFF");
              fetchOfficialSchedules();
              fetchPayrollData();
            } else {
              alert("Lỗi khi cập nhật OFF!");
            }
          } else {
            alert("Đã là ca OFF");
          }
        } else {
          // Save / Update schedule & attendance via manual-log API
          const body = {
            scheduleId: existing?.id || null,
            userId,
            locationId: activeLocation?.id || "govap-branch",
            date,
            startTime: cellStartTime,
            endTime: cellEndTime,
            isSecurity: cellIsSecurity,
            isNightShift: cellIsNightShift,
            recordAttendance: cellRecordAttendance,
            checkInTime: cellRecordAttendance ? (cellCustomTimes ? cellCheckInTime : cellStartTime) : null,
            checkOutTime: cellRecordAttendance ? (cellCustomTimes ? cellCheckOutTime : cellEndTime) : null,
            note: cellNote,
            adminName: activeStaff?.name || "Admin"
          };

          const res = await fetch(`${getApiBaseUrl()}/api/attendance/manual-log`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
          });

          if (res.ok) {
            alert("Lưu ca làm việc & chấm công thành công!");
            fetchOfficialSchedules();
            fetchPayrollData();
          } else {
            const errData = await res.json();
            alert(errData.message || "Lỗi khi lưu ca làm việc!");
          }
        }
        setEditingCell(null);
      } catch (err) {
        console.error(err);
        alert("Lỗi mạng khi lưu!");
      }
    };

    const handleManualLogSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!manualStaffId) {
        alert("Vui lòng chọn nhân viên!");
        return;
      }
      if (!manualDate) {
        alert("Vui lòng chọn ngày làm việc!");
        return;
      }
      if (!manualStartTime || !manualEndTime) {
        alert("Vui lòng chọn giờ bắt đầu và kết thúc ca!");
        return;
      }

      setManualSubmitting(true);
      const isSchedule = manualLogMode === "schedule";
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/attendance/manual-log`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: manualStaffId,
            locationId: activeLocation?.id || "govap-branch",
            date: manualDate,
            startTime: manualStartTime,
            endTime: manualEndTime,
            isSecurity: manualIsSecurity,
            isNightShift: manualIsNightShift,
            checkInTime: !isSchedule && manualRecordAttendance ? manualCheckInTime : null,
            checkOutTime: !isSchedule && manualRecordAttendance ? manualCheckOutTime : null,
            recordAttendance: !isSchedule && manualRecordAttendance,
            note: manualNote.trim(),
            adminName: activeStaff?.name || "Admin"
          })
        });

        const data = await res.json();
        if (res.ok) {
          alert(isSchedule ? "Lên lịch ca trực thành công!" : "Lưu chấm công / Thêm giờ làm thành công!");
          setShowManualLogModal(false);
          fetchOfficialSchedules();
          fetchPayrollData();
        } else {
          alert(data.message || (isSchedule ? "Lên lịch ca trực thất bại!" : "Ghi nhận giờ làm thất bại!"));
        }
      } catch (err) {
        console.error(err);
        alert(isSchedule ? "Lỗi kết nối khi lên lịch ca trực!" : "Lỗi kết nối khi ghi nhận giờ làm!");
      } finally {
        setManualSubmitting(false);
      }
    };

    // Preset options for quick register/matrix setup
    const presetOptions = [
      { value: "OFF", label: "OFF" },
      { value: "06:00-14:00", label: "Sáng (06-14)" },
      { value: "07:00-14:00", label: "Sáng (07-14)" },
      { value: "14:00-23:00", label: "Chiều (14-23)" },
      { value: "17:00-23:00", label: "Tối (17-23)" },
      { value: "23:00-07:00", label: "Khuya (23-07)" }
    ];

    // Handle Quick Avail registration
    const handleQuickAvailChange = async (userId: string, date: string, value: string) => {
      try {
        // Find existing availability
        const existing = devAvailsList.find((a: any) => a.userId === userId && a.date === date);

        if (value === "OFF") {
          if (existing) {
            const res = await fetch(`${getApiBaseUrl()}/api/attendance/availability/${existing.id}`, { method: "DELETE" });
            if (res.ok) fetchAvailabilities();
          }
        } else {
          const [start, end] = value.split("-");
          const body = {
            userId,
            date,
            startTime: start,
            endTime: end,
            locationId: activeLocation?.id || "govap-branch"
          };
          const url = existing
            ? `${getApiBaseUrl()}/api/attendance/availability/${existing.id}`
            : `${getApiBaseUrl()}/api/attendance/availability`;
          const method = existing ? "PUT" : "POST";

          const res = await fetch(url, {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
          });
          if (res.ok) fetchAvailabilities();
        }
      } catch (err) {
        console.error(err);
      }
    };

    return (
      <div className="space-y-6 anim-fadeUp text-[#4B3621]">
        {/* HEADER */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-gray-200/50 pb-4">
          <div>
            <h2 className="text-2xl font-black uppercase tracking-tight text-[#7c4831]">QUẢN LÝ LỊCH CA</h2>
            <p className="text-xs font-bold text-[#7c4831]/60 uppercase mt-0.5">
              Tuần {weekDays[0].dayNum} – {weekDays[6].dayNum} ({weekDays[0].dateStr.split('-')[0]})
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {/* Week offsets */}
            <div className="flex gap-1 bg-[#FAF9F6] border border-gray-150 p-1 rounded-2xl">
              <button onClick={() => setWeekOffset(weekOffset - 1)} className="py-1.5 px-3 rounded-xl text-xs font-bold text-[#4B3621] hover:bg-[#7c4831]/5">Tuần trước</button>
              <button onClick={() => setWeekOffset(0)} className={`py-1.5 px-3 rounded-xl text-xs font-bold transition-all ${weekOffset === 0 ? "bg-[#7c4831] text-white shadow-xs" : "text-[#4B3621] hover:bg-[#7c4831]/5"}`}>Tuần này</button>
              <button onClick={() => setWeekOffset(weekOffset + 1)} className="py-1.5 px-3 rounded-xl text-xs font-bold text-[#4B3621] hover:bg-[#7c4831]/5">Tuần sau</button>
            </div>

            {/* Registration Gate Status */}
            <div className="flex items-center gap-2 bg-[#FAF9F6] border border-gray-150 py-1.5 px-3 rounded-2xl shadow-xs">
              <span className="text-xs font-bold text-[#7c4831] uppercase">Cổng đăng ký:</span>
              <button
                onClick={handleToggleRegGate}
                type="button"
                className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${!isRegGateLocked ? 'bg-emerald-600' : 'bg-gray-250'}`}
              >
                <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${!isRegGateLocked ? 'translate-x-5' : 'translate-x-0'}`} />
              </button>
              <span className={`text-[10px] font-black uppercase ${!isRegGateLocked ? "text-emerald-700" : "text-gray-400"}`}>
                {!isRegGateLocked ? "ĐANG MỞ" : "ĐÃ KHÓA"}
              </span>
            </div>

            {/* Standard actions */}
            

            <button
              type="button"
              onClick={() => {
                setManualStaffId(staffOnly[0]?.id || staffList[0]?.id || "");
                setManualDate(new Date().toISOString().split("T")[0]);
                setManualStartTime("08:00");
                setManualEndTime("16:00");
                setManualCheckInTime("08:00");
                setManualCheckOutTime("16:00");
                setManualRecordAttendance(true);
                setManualNote("Quên chấm công");
                setManualCustomTimes(false);
                setManualLogMode("attendance");
                setShowManualLogModal(true);
              }}
              className="btn btn-primary py-1.5 px-3 text-xs font-bold flex items-center gap-1 cursor-pointer rounded-xl shadow-xs"
            >
              <Plus size={14} />
              <span>Chấm công bù</span>
            </button>
          </div>
        </div>

        {/* SUB-TABS (Segmented Control style) */}
        <div className="flex flex-wrap gap-2 items-center">
          <div className="flex gap-1 bg-[#FAF9F6] border border-gray-200 p-1 rounded-2xl max-w-lg shadow-xs">
            <button
              onClick={() => { setDevTab("matrix"); setSelectedDayDetail(null); }}
              className={`py-1.5 px-4 text-xs font-extrabold uppercase rounded-xl transition-all ${devTab === "matrix" && !selectedDayDetail ? "bg-white text-[#7c4831] shadow-xs" : "text-[#7c4831]/60 hover:bg-white/30 hover:text-[#7c4831]"}`}
            >
              Bảng phân ca chính (Theo ca)
            </button>
            <button
              onClick={() => { setDevTab("avail_matrix"); setSelectedDayDetail(null); }}
              className={`py-1.5 px-4 text-xs font-extrabold uppercase rounded-xl transition-all ${devTab === "avail_matrix" ? "bg-white text-[#7c4831] shadow-xs" : "text-[#7c4831]/60 hover:bg-white/30 hover:text-[#7c4831]"}`}
            >
              Bảng đăng ký ca rảnh (Theo nhân sự)
            </button>
          </div>
          {selectedDayDetail && (
            <div className="bg-amber-50 border border-amber-250 py-1.5 px-4 text-xs font-extrabold text-[#7c4831] uppercase rounded-2xl shadow-xs">
              Chi tiết ngày: {selectedDayDetail.split('-').reverse().join('/')}
            </div>
          )}
        </div>

        {/* KPI CARDS */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
          <div className="card p-3 bg-stone-50 border border-stone-200 rounded-2xl flex flex-col justify-between">
            <span className="text-[9px] font-black uppercase text-stone-500 tracking-wider">Tổng nhân viên</span>
            <span className="text-xl font-black mt-1 text-[#4B3621]">{totalStaff} người</span>
          </div>
          <div className="card p-3 bg-stone-50 border border-stone-200 rounded-2xl flex flex-col justify-between">
            <span className="text-[9px] font-black uppercase text-stone-500 tracking-wider">Tổng số ca tuần</span>
            <span className="text-xl font-black mt-1 text-[#4B3621]">{totalShifts} ca</span>
          </div>
          <div className="card p-3 bg-emerald-50/55 border border-emerald-150 rounded-2xl flex flex-col justify-between">
            <span className="text-[9px] font-black uppercase text-emerald-700 tracking-wider">Ca khớp 100% (Xanh)</span>
            <span className="text-xl font-black mt-1 text-emerald-800">{greenShiftsCount} ca</span>
          </div>
          <div className="card p-3 bg-amber-50/55 border border-amber-150 rounded-2xl flex flex-col justify-between">
            <span className="text-[9px] font-black uppercase text-amber-700 tracking-wider">Ca thay đổi (Vàng)</span>
            <span className="text-xl font-black mt-1 text-amber-800">{yellowShiftsCount} ca</span>
          </div>
          <div className="card p-3 bg-rose-50/55 border border-rose-150 rounded-2xl flex flex-col justify-between">
            <span className="text-[9px] font-black uppercase text-rose-700 tracking-wider">Sai đăng ký (Đỏ)</span>
            <span className="text-xl font-black mt-1 text-rose-800">{redShiftsCount} ca</span>
          </div>
        </div>

        {/* TAB 1: BẢNG PHÂN CA CHÍNH (THEO BUỔI CA) */}
        {devTab === "matrix" && (() => {
          const shiftCategories = [
            { key: "sang", title: "Ca Sáng", hours: "06:00 - 12:00", startHour: 6, endHour: 12 },
            { key: "chieu", title: "Ca Chiều", hours: "12:00 - 18:00", startHour: 12, endHour: 18 },
            { key: "toi", title: "Ca Tối", hours: "18:00 - 00:00", startHour: 18, endHour: 24 },
            { key: "khuya", title: "Ca Khuya", hours: "00:00 - 06:00", startHour: 0, endHour: 6 }
          ];

          const activeCategories = shiftCategories;
          const isCompact = scheduleZoom <= 85;

          return (
            <div className="space-y-2 sm:space-y-3">
              {/* Thông báo sao chép / tải ảnh thành công */}
              {exportSuccessMsg && (
                <div className="fixed bottom-6 right-6 z-50 bg-emerald-700 text-white px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-2 font-bold text-xs anim-fadeUp border border-emerald-500">
                  <Check size={16} className="text-emerald-200" />
                  <span>{exportSuccessMsg}</span>
                </div>
              )}

              {/* KHUNG ĐƯỢC CHỤP ẢNH TỰ ĐỘNG BẰNG NÚT BẤM */}
              <div ref={scheduleCaptureRef} className="bg-white rounded-2xl sm:rounded-3xl p-1.5 sm:p-4 border border-stone-200 shadow-sm space-y-2 sm:space-y-3 w-full">
                {/* BANNER THƯƠNG HIỆU THE MOODS COFFEE (Tự động hiện khi Copy ảnh gửi Zalo) */}
                {isExportingSchedule && (
                  <div className="bg-[#7c4831] text-white p-2.5 sm:p-4 rounded-xl sm:rounded-2xl shadow-sm flex flex-wrap justify-between items-center gap-2 anim-fadeUp">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center font-black text-amber-200 text-base sm:text-xl shadow-xs">
                        ☕
                      </div>
                      <div>
                        <h2 className="text-xs sm:text-base font-black uppercase tracking-wider text-amber-100 flex items-center gap-1.5">
                          <span>THE MOODS COFFEE</span>
                          <span className="opacity-60">•</span>
                          <span>BẢNG PHÂN CÔNG LỊCH TRỰC TUẦN</span>
                        </h2>
                        <p className="text-[9.5px] sm:text-[11px] text-amber-200/90 font-bold mt-0.5">
                          Từ {weekDays[0]?.label} ({weekDays[0]?.dayNum}) đến {weekDays[6]?.label} ({weekDays[6]?.dayNum}) • {activeCategories.length} Buổi ca: {activeCategories.map(c => c.title).join(' • ')}
                        </p>
                      </div>
                    </div>
                    <div className="text-right text-[9.5px] text-amber-100/90 font-bold hidden sm:block">
                      <div>THE MOODS HRM SYSTEM</div>
                      <div className="text-[8.5px] text-amber-200/70 mt-0.5">Lịch trực chính thức toàn chi nhánh</div>
                    </div>
                  </div>
                )}

                {/* Chú thích ca (Legend guide) - Siêu gọn gàng trên mobile */}
                <div className="p-1.5 sm:p-2 bg-[#FAF9F6] border border-gray-150 rounded-xl flex flex-wrap items-center justify-center gap-x-2.5 sm:gap-x-5 gap-y-1 text-[8px] sm:text-[9.5px] font-black uppercase text-[#7c4831]">
                  <div className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block shadow-2xs" />
                    <span>Đang trực</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-blue-500 inline-block shadow-2xs" />
                    <span>Đã xong</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-gray-400 inline-block shadow-2xs" />
                    <span>Chưa chấm</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-rose-500 inline-block shadow-2xs" />
                    <span>Xin vắng</span>
                  </div>
                </div>

                <div className="card p-0 overflow-hidden border border-gray-200 shadow-xs bg-white w-full rounded-2xl">
                  {/* TOOLBAR: Tiêu đề + Nút Copy Zalo + Chế độ chụp + Thu phóng */}
                  <div className="p-2 sm:p-3 border-b border-gray-150 bg-[#FAF9F6] flex flex-wrap justify-between items-center gap-2">
                    <div>
                      <h3 className="text-xs sm:text-sm font-black uppercase text-[#7c4831]">
                        Lịch Trực Tuần <span className="hidden sm:inline">(Theo Ca Làm Việc)</span>
                      </h3>
                      <p className="text-[9px] text-[#7c4831]/70 font-semibold mt-0.5 hidden sm:block">
                        Sắp xếp trực quan theo từng ca làm việc trong ngày • Bấm ☰ ở các thứ để xem chi tiết ca bên dưới
                      </p>
                    </div>

                    {/* Actions & Zoom Toolbar */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {/* NÚT COPY ẢNH LỊCH TRỰC GỬI ZALO */}
                      <button
                        type="button"
                        onClick={() => handleExportScheduleImage("copy")}
                        disabled={isExportingSchedule}
                        className="px-2.5 py-1.5 sm:px-3 sm:py-1.5 rounded-xl text-[11px] sm:text-xs font-black uppercase flex items-center gap-1.5 transition-all cursor-pointer shadow-xs bg-[#7c4831] hover:bg-[#5e3524] active:scale-95 text-white disabled:opacity-50"
                        title="Sao chép ảnh toàn bộ bảng lịch trực vào Clipboard để dán (Ctrl+V) ngay vào nhóm Zalo hoặc Messenger"
                      >
                        {isExportingSchedule ? (
                          <>
                            <RefreshCw size={12} className="animate-spin" />
                            <span>Đang copy...</span>
                          </>
                        ) : (
                          <>
                            <Copy size={12} />
                            <span>📋 Copy gửi Zalo</span>
                          </>
                        )}
                      </button>

                      {/* Zoom In / Out Controls (Gọn gàng trên mobile) */}
                      <div className="flex items-center gap-0.5 bg-white border border-stone-250 rounded-xl px-1.5 py-1 shadow-2xs">
                        <button
                          type="button"
                          onClick={() => setScheduleZoom(prev => Math.max(50, prev - 10))}
                          disabled={scheduleZoom <= 50}
                          className="p-0.5 text-stone-700 hover:bg-stone-100 disabled:opacity-30 cursor-pointer"
                          title="Thu nhỏ (-10%)"
                        >
                          <ZoomOut size={12} />
                        </button>

                        <span className="text-[10px] font-mono font-black text-[#7c4831] px-1 min-w-[28px] text-center">
                          {scheduleZoom}%
                        </span>

                        <button
                          type="button"
                          onClick={() => setScheduleZoom(prev => Math.min(130, prev + 10))}
                          disabled={scheduleZoom >= 130}
                          className="p-0.5 text-stone-700 hover:bg-stone-100 disabled:opacity-30 cursor-pointer"
                          title="Phóng to (+10%)"
                        >
                          <ZoomIn size={12} />
                        </button>

                        {scheduleZoom !== 100 && (
                          <button
                            type="button"
                            onClick={() => setScheduleZoom(100)}
                            className="text-[9px] font-extrabold text-blue-700 hover:underline ml-0.5 pl-0.5 border-l border-stone-200 cursor-pointer hidden sm:inline"
                            title="Về 100% mặc định"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div 
                    className="overflow-x-auto w-full" 
                    style={{ 
                      WebkitOverflowScrolling: "touch", 
                      touchAction: "pan-x pan-y"
                    }}
                  >
                    <table
                      className="w-full min-w-[880px] sm:min-w-[1000px] text-center border-collapse"
                      style={scheduleZoom !== 100 ? { zoom: `${scheduleZoom}%` } : undefined}
                    >
                    <thead>
                      <tr className="bg-stone-50 border-b border-gray-150 text-[#7c4831] text-[10px] font-black uppercase tracking-wider">
                        <th className="p-1.5 sm:p-3 text-left w-[85px] min-w-[85px] sm:w-[120px] sm:min-w-[120px] whitespace-nowrap text-[9px] sm:text-[10px]">Buổi ca</th>
                        {weekDays.map(day => {
                          const isSelected = selectedDayDetail === day.dateStr;
                          return (
                            <th
                              key={day.dateStr}
                              onClick={() => {
                                setSelectedDayDetail(day.dateStr);
                                setTimeout(() => {
                                  const el = document.getElementById("daily-detail-section");
                                  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
                                }, 100);
                              }}
                              className={`p-1.5 md:p-2 border-l border-gray-200 hover:bg-amber-100/60 cursor-pointer transition-all select-none group relative ${
                                isSelected ? "bg-amber-100/80 ring-2 ring-inset ring-[#7c4831]" : ""
                              }`}
                              title="Bấm để xem và sửa chi tiết phân ca ngày này bên dưới"
                            >
                              <div className="flex flex-col items-center justify-center gap-0.5 py-0.5">
                                <div className="flex items-center gap-1">
                                  <span className={`text-[9.5px] md:text-[10.5px] font-black transition-colors ${isSelected ? "text-[#7c4831]" : "group-hover:text-[#7c4831]"}`}>
                                    {day.label}
                                  </span>
                                  <span 
                                    className={`p-1 rounded-md transition-all shadow-2xs flex items-center justify-center ${
                                      isSelected 
                                        ? "bg-[#7c4831] text-white" 
                                        : "bg-stone-200/80 text-stone-600 group-hover:bg-[#7c4831] group-hover:text-white group-hover:scale-110"
                                    }`} 
                                    title="Bấm xem bảng phân ca chi tiết ngày này bên dưới"
                                  >
                                    <Menu size={11} className="stroke-[2.5]" />
                                  </span>
                                </div>
                                <div className="text-gray-400 group-hover:text-[#7c4831] text-[8px] md:text-[9px] font-bold">
                                  {day.dayNum}
                                </div>
                                {isSelected && (
                                  <span className="text-[7.5px] font-black text-[#7c4831] uppercase tracking-tighter bg-white px-1.5 py-0.2 rounded-full border border-[#7c4831]/30 mt-0.5 shadow-2xs">
                                    Đang xem ▼
                                  </span>
                                )}
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-150 text-[11px] font-bold text-[#4B3621]">
                      {activeCategories.map(cat => (
                        <tr key={cat.key} className="hover:bg-stone-50/30 transition-colors">
                          <td className="p-1.5 sm:p-3 text-left bg-stone-50/30 w-[85px] min-w-[85px] sm:w-[120px] sm:min-w-[120px] whitespace-nowrap">
                            <div className="font-extrabold text-[10.5px] sm:text-xs uppercase text-[#7c4831]">{cat.title}</div>
                            <div className="text-[9px] text-gray-400 font-semibold mt-0.5">{cat.hours}</div>
                          </td>
                          {weekDays.map(day => {
                            const cellScheds = weekScheds.filter((s: any) => s.date === day.dateStr && getPrimaryShiftCategoryKey(s.startTime, s.endTime) === cat.key);

                            return (
                              <td key={day.dateStr} className={`p-1 sm:p-1.5 border-l border-gray-150 align-top text-left min-w-[110px] sm:min-w-[125px]`}>
                                <div className={`space-y-1.5 ${isCompact ? "min-h-[44px]" : "min-h-[95px]"} flex flex-col justify-start`}>
                                  {cellScheds.length === 0 ? (
                                    <div
                                      onClick={() => {
                                        setManualStaffId(staffOnly[0]?.id || "");
                                        setManualDate(day.dateStr);
                                        setManualStartTime(cat.hours.split(" - ")[0]);
                                        setManualEndTime(cat.hours.split(" - ")[1]);
                                        setManualCheckInTime(cat.hours.split(" - ")[0]);
                                        setManualCheckOutTime(cat.hours.split(" - ")[1]);
                                        setManualRecordAttendance(false);
                                        setManualCustomTimes(false);
                                        setManualIsSecurity(false);
                                        setManualIsNightShift(false);
                                        setManualNote("");
                                        setManualLogMode("schedule");
                                        setShowManualLogModal(true);
                                      }}
                                      className={`${isCompact ? "py-2 px-1 text-[8px]" : "py-6 px-1 text-[8.5px]"} text-center border border-dashed border-gray-200 hover:border-[#7c4831]/40 hover:bg-amber-50/30 rounded-xl text-gray-400 font-extrabold uppercase cursor-pointer transition-all flex-grow flex flex-col items-center justify-center gap-0.5 group select-none`}
                                    >
                                      <Plus size={isCompact ? 10 : 13} className="text-gray-300 group-hover:text-[#7c4831] transition-colors" />
                                      <span className="group-hover:text-[#7c4831]">{isCompact ? "Trống" : "Trống • Bấm xếp ca"}</span>
                                    </div>
                                  ) : (
                                    <>
                                      {cellScheds.map((sched: any) => {
                                        const sIdx = staffOnly.findIndex((s: any) => s.id === sched.userId);
                                        const s = sIdx !== -1 ? staffOnly[sIdx] : staffList.find((x: any) => x.id === sched.userId) || { fullName: "Nhân viên", phoneNumber: "" };
                                        const skill = sIdx !== -1 ? getStaffSkill(sIdx) : "Nhân viên";
                                        const col = sIdx !== -1 ? getStaffColor(sIdx) : { bg: "bg-amber-50 border-amber-200 text-[#4B3621]" };
                                        const crossesMidnight = parseTime(sched.endTime) < parseTime(sched.startTime);
                                        const isLeaveApproved = (requests || []).some((r: any) => r.type === "leave" && r.targetShiftId === sched.id && r.status === "approved");

                                        // Kiểm tra xem ca trực đã qua giờ kết thúc chưa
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
                                        // Nếu đã có CheckOut hoặc (đã Check-In nhưng ca đã quá giờ kết thúc -> tự ngưng ca)
                                        const hasClockedOut = !!(sched.clockedOut || sched.checkOutTime) || (hasClockedIn && isShiftPassed);
                                        const isAutoEnded = hasClockedIn && !sched.clockedOut && !sched.checkOutTime && isShiftPassed;

                                        return (
                                          <div
                                            key={sched.id}
                                            onClick={() => {
                                              setEditingCell({
                                                scheduleId: sched.id,
                                                userId: sched.userId,
                                                userName: s.fullName,
                                                date: day.dateStr,
                                                dateLabel: `${day.label} (${day.dayNum})`
                                              });
                                              setCellIsOff(false);
                                              setCellStartTime(sched.startTime);
                                              setCellEndTime(sched.endTime);
                                              setCellIsSecurity(!!sched.isSecurity);
                                              setCellIsNightShift(!!sched.isNightShift);
                                              setCellHasExistingAtt(hasClockedIn);
                                              setCellRecordAttendance(hasClockedIn);
                                              setCellCheckInTime(sched.checkInTime ? sched.checkInTime.slice(0, 5) : sched.startTime);
                                              setCellCheckOutTime(sched.checkOutTime ? sched.checkOutTime.slice(0, 5) : sched.endTime);
                                              setCellCustomTimes(false);
                                              setCellNote("Điều chỉnh ca làm việc");
                                            }}
                                            className={`${isCompact ? "p-1.5 rounded-xl space-y-0.5" : "p-2.5 rounded-2xl space-y-1.5"} border-2 ${col.bg} shadow-xs transition-all hover:scale-[1.02] cursor-pointer`}
                                          >
                                            <div className="font-extrabold uppercase text-[10.5px] sm:text-xs tracking-tight truncate flex items-center justify-between gap-1">
                                              <span className="truncate">{s.fullName}</span>
                                              <div className="flex items-center gap-0.5 shrink-0">
                                                {!isCompact && <span className="text-[8px] sm:text-[8.5px] px-1.5 py-0.5 rounded bg-black/5 font-black">{skill}</span>}
                                                {sched.isSecurity && <span title="Bảo vệ" className="text-[9px]">🛡️</span>}
                                                {sched.isNightShift && <span title="Ca khuya" className="text-[9px]">🌙</span>}
                                              </div>
                                            </div>
                                            <div className="text-[9px] sm:text-[10px] font-black opacity-90 flex items-center gap-1">
                                              <Clock size={isCompact ? 10 : 12} className="shrink-0" />
                                              <span>{sched.startTime} – {sched.endTime}{crossesMidnight ? " (Hôm sau)" : ""}</span>
                                            </div>

                                            {!isCompact && (
                                              <>
                                                {sched.isSecurity && (
                                                  <div className="text-[7.5px] font-black uppercase text-blue-900 bg-blue-100/90 px-1.5 py-0.5 rounded-md border border-blue-300 w-fit flex items-center gap-1 shadow-2xs">
                                                    🛡️ Bảo vệ (+{Number(securityAllowancePerHour || 2000).toLocaleString("vi-VN")}đ/h)
                                                  </div>
                                                )}

                                                {sched.isNightShift && (
                                                  <div className="text-[7.5px] font-black uppercase text-purple-900 bg-purple-100/90 px-1.5 py-0.5 rounded-md border border-purple-300 w-fit flex items-center gap-1 shadow-2xs">
                                                    🌙 Ca khuya (+{Number(nightAllowancePerHour || 5000).toLocaleString("vi-VN")}đ/h)
                                                  </div>
                                                )}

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
                                              </>
                                            )}
                                          </div>
                                        );
                                      })}

                                      <button
                                          type="button"
                                          onClick={() => {
                                            setManualStaffId(staffOnly[0]?.id || "");
                                            setManualDate(day.dateStr);
                                            setManualStartTime(cat.hours.split(" - ")[0]);
                                            setManualEndTime(cat.hours.split(" - ")[1]);
                                            setManualCheckInTime(cat.hours.split(" - ")[0]);
                                            setManualCheckOutTime(cat.hours.split(" - ")[1]);
                                            setManualRecordAttendance(false);
                                            setManualCustomTimes(false);
                                            setManualIsSecurity(false);
                                            setManualIsNightShift(false);
                                            setManualNote("");
                                            setManualLogMode("schedule");
                                            setShowManualLogModal(true);
                                          }}
                                          data-exclude-export="true" className="w-full py-1 text-center rounded-xl border border-dashed border-gray-200 hover:border-[#7c4831] hover:bg-[#7c4831]/5 text-[8.5px] font-extrabold uppercase text-[#7c4831] transition-all flex items-center justify-center gap-1 cursor-pointer"
                                        >
                                          <Plus size={10} />
                                          <span>+ Thêm người</span>
                                        </button>
                                    </>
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
                {/* FOOTER WATERMARK TRÊN ẢNH XUẤT */}
                <div className="pt-2 px-2 flex flex-wrap justify-between items-center text-[9.5px] font-bold text-stone-400 border-t border-stone-150">
                  <span>The Moods HRM • Hệ thống quản lý vận hành & chấm công F&B</span>
                  <span>Xuất lịch lúc: {new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} ngày {new Date().toLocaleDateString("vi-VN")}</span>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

        {/* TAB 2: BẢNG ĐĂNG KÝ CA RẢNH (THEO NHÂN VIÊN) */}
        {devTab === "avail_matrix" && !selectedDayDetail && (
          <div className="space-y-3">
            {/* Legend guide for Availability */}
            <div className="card p-3 bg-[#FAF9F6] border border-gray-150 rounded-2xl flex flex-wrap justify-center gap-6 text-[9px] md:text-[10px] font-extrabold uppercase text-[#7c4831]">
              <div className="flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded-md bg-emerald-100 border border-emerald-300 inline-block" />
                <span>Đã xếp ca làm việc</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded-md bg-[#E6F4FE] border border-blue-400 inline-block" />
                <span>Có đăng ký rảnh (Chờ xếp)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded-md bg-stone-100 border border-stone-200 inline-block" />
                <span>Bận (OFF / Chưa đăng ký)</span>
              </div>
            </div>

            <div className="card p-0 overflow-hidden border border-gray-200 shadow-md bg-white w-full">
              <div className="p-3 border-b border-gray-150 bg-[#FAF9F6] flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h3 className="text-xs font-black uppercase text-[#7c4831]">Bảng Đăng Ký Ca Rảnh (Theo Nhân Sự)</h3>
                  <p className="text-[9px] text-[#7c4831]/70 font-semibold mt-0.5">Theo dõi lịch rảnh của từng nhân viên để sắp xếp ca trực phù hợp • Bấm ☰ ở các thứ để xem chi tiết ca bên dưới</p>
                </div>

                {/* Zoom Controls for Availability Matrix */}
                <div className="flex items-center gap-1 bg-white border-2 border-stone-200/90 rounded-xl px-2 py-1 shadow-2xs">
                  <span className="text-[10px] font-black uppercase text-stone-500 mr-1 hidden sm:inline">Thu phóng:</span>
                  <button
                    type="button"
                    onClick={() => setScheduleZoom(prev => Math.max(50, prev - 10))}
                    disabled={scheduleZoom <= 50}
                    className="p-1 rounded-lg text-stone-700 hover:bg-stone-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    title="Thu nhỏ (-10%)"
                  >
                    <ZoomOut size={14} />
                  </button>

                  <div className="flex items-center gap-1">
                    {[70, 85, 100].map(lvl => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setScheduleZoom(lvl)}
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-black transition-colors cursor-pointer ${
                          scheduleZoom === lvl ? "bg-[#7c4831] text-white" : "text-stone-600 hover:bg-stone-100"
                        }`}
                      >
                        {lvl}%
                      </button>
                    ))}
                    <span className="text-[11px] font-mono font-black text-[#7c4831] px-1 min-w-[38px] text-center">
                      {scheduleZoom}%
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setScheduleZoom(prev => Math.min(130, prev + 10))}
                    disabled={scheduleZoom >= 130}
                    className="p-1 rounded-lg text-stone-700 hover:bg-stone-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    title="Phóng to (+10%)"
                  >
                    <ZoomIn size={14} />
                  </button>

                  {scheduleZoom !== 100 && (
                    <button
                      type="button"
                      onClick={() => setScheduleZoom(100)}
                      className="text-[9.5px] font-extrabold text-blue-700 hover:underline ml-1 pl-1 border-l border-stone-200 cursor-pointer"
                      title="Về 100% mặc định"
                    >
                      Đặt lại
                    </button>
                  )}
                </div>
              </div>

              <div 
                className="overflow-x-auto w-full" 
                style={{ 
                  WebkitOverflowScrolling: "touch", 
                  touchAction: "pan-x pan-y"
                }}
              >
                <table
                  className="w-full min-w-[1000px] text-center border-collapse"
                  style={scheduleZoom !== 100 ? { zoom: `${scheduleZoom}%` } : undefined}
                >
                  <thead>
                    <tr className="bg-[#FAF9F6] border-b border-gray-200 text-[#7c4831] text-[10px] font-black uppercase tracking-wider">
                      <th className="p-3 text-left w-[130px] min-w-[130px] whitespace-nowrap">Nhân viên</th>
                      {weekDays.map(day => {
                        const isSelected = selectedDayDetail === day.dateStr;
                        return (
                          <th
                            key={day.dateStr}
                            onClick={() => {
                              setSelectedDayDetail(day.dateStr);
                              setTimeout(() => {
                                const el = document.getElementById("daily-detail-section");
                                if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
                              }, 100);
                            }}
                            className={`p-1.5 md:p-2 border-l border-gray-250/70 hover:bg-amber-100/60 cursor-pointer transition-all select-none group relative ${
                              isSelected ? "bg-amber-100/80 ring-2 ring-inset ring-[#7c4831]" : ""
                            }`}
                            title="Bấm để xem và sửa chi tiết phân ca ngày này bên dưới"
                          >
                            <div className="flex flex-col items-center justify-center gap-0.5 py-0.5">
                              <div className="flex items-center gap-1">
                                <span className={`text-[9.5px] md:text-[10.5px] font-black transition-colors ${isSelected ? "text-[#7c4831]" : "group-hover:text-[#7c4831]"}`}>
                                  {day.label}
                                </span>
                                <span 
                                  className={`p-1 rounded-md transition-all shadow-2xs flex items-center justify-center ${
                                    isSelected 
                                      ? "bg-[#7c4831] text-white" 
                                      : "bg-stone-200/80 text-stone-600 group-hover:bg-[#7c4831] group-hover:text-white group-hover:scale-110"
                                  }`} 
                                  title="Bấm xem bảng phân ca chi tiết ngày này bên dưới"
                                >
                                  <Menu size={11} className="stroke-[2.5]" />
                                </span>
                              </div>
                              <div className="text-gray-400 group-hover:text-[#7c4831] text-[8px] md:text-[9px] font-bold">
                                {day.dayNum}
                              </div>
                              {isSelected && (
                                <span className="text-[7.5px] font-black text-[#7c4831] uppercase tracking-tighter bg-white px-1.5 py-0.2 rounded-full border border-[#7c4831]/30 mt-0.5 shadow-2xs">
                                  Đang xem ▼
                                </span>
                              )}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-150 text-[11px] font-bold text-[#4B3621]">
                    {staffOnly.map((staff: any) => (
                      <tr key={staff.id} className="hover:bg-stone-50/50 transition-colors">
                        <td className="p-3 text-left bg-stone-50/30 w-[130px] min-w-[130px] whitespace-nowrap">
                          <div className="font-extrabold uppercase">{staff.fullName}</div>
                          <div className="text-[9px] text-gray-400 font-semibold mt-0.5">{staff.phoneNumber || "Không SĐT"}</div>
                        </td>
                        {weekDays.map(day => {
                          const avails = devAvailsList.filter((a: any) => a.userId === staff.id && a.date === day.dateStr);
                          const sched = weekScheds.find((s: any) => s.userId === staff.id && s.date === day.dateStr);
                          const hasAvail = avails.length > 0;

                          return (
                            <td
                              key={day.dateStr}
                              onClick={() => {
                                setEditingCell({
                                  scheduleId: sched?.id,
                                  userId: staff.id,
                                  userName: staff.fullName,
                                  date: day.dateStr,
                                  dateLabel: `${day.label} (${day.dayNum})`
                                });
                                if (sched) {
                                  setCellIsOff(false);
                                  setCellStartTime(sched.startTime);
                                  setCellEndTime(sched.endTime);
                                  const hasAtt = !!(sched.clockedIn || sched.checkInTime);
                                  setCellHasExistingAtt(hasAtt);
                                  setCellRecordAttendance(hasAtt);
                                  setCellCustomTimes(false);
                                  setCellCheckInTime(sched.checkInTime ? sched.checkInTime.slice(0, 5) : sched.startTime);
                                  setCellCheckOutTime(sched.checkOutTime ? sched.checkOutTime.slice(0, 5) : sched.endTime);
                                  setCellNote(hasAtt ? "Điều chỉnh chấm công" : "Xếp ca trực");
                                } else {
                                  setCellIsOff(false);
                                  setCellHasExistingAtt(false);
                                  setCellRecordAttendance(false);
                                  setCellCustomTimes(false);
                                  if (hasAvail) {
                                    setCellStartTime(avails[0].startTime);
                                    setCellEndTime(avails[0].endTime);
                                    setCellCheckInTime(avails[0].startTime);
                                    setCellCheckOutTime(avails[0].endTime);
                                  } else {
                                    setCellStartTime("08:00");
                                    setCellEndTime("16:00");
                                    setCellCheckInTime("08:00");
                                    setCellCheckOutTime("16:00");
                                  }
                                  setCellNote("Chốt ca từ ca rảnh");
                                }
                              }}
                              className="p-2 border-l border-gray-150 cursor-pointer select-none align-middle"
                            >
                              {sched ? (
                                <div className="p-2 rounded-xl border border-emerald-300 bg-emerald-100/80 text-emerald-950 text-center space-y-1 shadow-xs hover:scale-[1.02] transition-transform">
                                  <div className="font-extrabold text-[10px]">
                                    {sched.startTime} – {sched.endTime}
                                  </div>
                                  <span className="text-[7.5px] bg-emerald-700 text-white font-black px-1.5 py-0.2 rounded block w-fit mx-auto uppercase">
                                    Đã chốt lịch
                                  </span>
                                </div>
                              ) : hasAvail ? (
                                <div className="p-2 rounded-xl border-2 border-dashed border-[#60A5FA] bg-[#E6F4FE] text-blue-950 text-center space-y-1 hover:bg-[#D4ECFC] transition-colors">
                                  <div className="font-extrabold text-[9.5px]">
                                    {avails.map((a: any) => `${a.startTime}-${a.endTime}`).join(", ")}
                                  </div>
                                  <span className="text-[7.5px] bg-blue-600 text-white font-black px-1.5 py-0.2 rounded block w-fit mx-auto uppercase">
                                    Rảnh (Bấm chốt ca)
                                  </span>
                                </div>
                              ) : (
                                <div className="py-2.5 text-center text-stone-400 text-[10px] font-bold uppercase opacity-60">
                                  Bận (OFF)
                                </div>
                              )}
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


        {/* DAILY DETAIL VIEW */}
        {devTab === "matrix" && selectedDayDetail && (
          <div id="daily-detail-section" className="space-y-4 anim-fadeUp mt-6 border-t-2 border-dashed border-[#7c4831]/20 pt-6 scroll-mt-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSelectedDayDetail(null)}
                  className="px-3.5 py-2 rounded-xl border border-stone-300 bg-white shadow-2xs text-xs font-black uppercase text-[#7c4831] hover:bg-stone-50 transition-all cursor-pointer"
                >
                  ← Quay lại
                </button>
                <h3 className="text-base sm:text-lg font-black uppercase text-[#7c4831]">
                  CHI TIẾT PHÂN CA NGÀY {selectedDayDetail.split('-').reverse().join('/')}
                </h3>
              </div>

              {/* Zoom Controls for Day Detail */}
              <div className="flex items-center gap-1 bg-white border-2 border-stone-200/90 rounded-xl px-2 py-1 shadow-2xs">
                <span className="text-[10px] font-black uppercase text-stone-500 mr-1 hidden sm:inline">Thu phóng:</span>
                <button
                  type="button"
                  onClick={() => setDetailZoom(prev => Math.max(50, prev - 10))}
                  disabled={detailZoom <= 50}
                  className="p-1 rounded-lg text-stone-700 hover:bg-stone-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  title="Thu nhỏ (-10%)"
                >
                  <ZoomOut size={14} />
                </button>
                <div className="flex items-center gap-1">
                  {[70, 85, 100].map(lvl => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setDetailZoom(lvl)}
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-black transition-colors cursor-pointer ${
                        detailZoom === lvl ? "bg-[#7c4831] text-white" : "text-stone-600 hover:bg-stone-100"
                      }`}
                    >
                      {lvl}%
                    </button>
                  ))}
                  <span className="text-[11px] font-mono font-black text-[#7c4831] px-1 min-w-[38px] text-center">
                    {detailZoom}%
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailZoom(prev => Math.min(130, prev + 10))}
                  disabled={detailZoom >= 130}
                  className="p-1 rounded-lg text-stone-700 hover:bg-stone-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  title="Phóng to (+10%)"
                >
                  <ZoomIn size={14} />
                </button>
                {detailZoom !== 100 && (
                  <button
                    type="button"
                    onClick={() => setDetailZoom(100)}
                    className="text-[9.5px] font-extrabold text-blue-700 hover:underline ml-1 pl-1 border-l border-stone-200 cursor-pointer"
                    title="Về 100% mặc định"
                  >
                    Đặt lại
                  </button>
                )}
              </div>
            </div>

            {(() => {
              const dayScheds = weekScheds.filter((s: any) => s.date === selectedDayDetail);

              const allCategories: Array<{
                key: "sang" | "chieu" | "toi" | "khuya";
                title: string;
                startHour: number;
                endHour: number;
                defaultStart: string;
                defaultEnd: string;
              }> = [
                { key: "sang", title: "SÁNG (06:00 - 12:00)", startHour: 6, endHour: 12, defaultStart: "06:00", defaultEnd: "12:00" },
                { key: "chieu", title: "CHIỀU (12:00 - 18:00)", startHour: 12, endHour: 18, defaultStart: "12:00", defaultEnd: "18:00" },
                { key: "toi", title: "TỐI (18:00 - 00:00)", startHour: 18, endHour: 24, defaultStart: "18:00", defaultEnd: "00:00" },
                { key: "khuya", title: "KHUYA (00:00 - 06:00)", startHour: 0, endHour: 6, defaultStart: "00:00", defaultEnd: "06:00" }
              ];

              const categories = allCategories;

              return (
                <div 
                  className={`grid ${categories.length === 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1 md:grid-cols-2 lg:grid-cols-4"} gap-4 sm:gap-5 transition-all`}
                  style={{ zoom: `${detailZoom}%` }}
                >
                  {categories.map(cat => {
                    const scheds = dayScheds.filter((s: any) => getPrimaryShiftCategoryKey(s.startTime, s.endTime) === cat.key);
                    const currentCount = scheds.length;
                    const requiredCount = 3; // Target default required staff per shift
                    const diff = currentCount - requiredCount;

                    // Find staff who registered free time for this day that overlaps with the shift hours,
                    // but are not currently scheduled in this shift.
                    const availableCandidates = staffOnly.filter((s: any) => {
                      const isScheduled = scheds.some((sc: any) => sc.userId === s.id);
                      if (isScheduled) return false;

                      const avails = devAvailsList.filter((a: any) => a.userId === s.id && a.date === selectedDayDetail);
                      if (avails.length === 0) return false;

                      return avails.some((a: any) => isShiftInTimeSlot(a.startTime, a.endTime, cat.startHour, cat.endHour));
                    });

                    const prefixId = cat.title.split(' ')[0]; // SANG, CHIEU, TOI, KHUYA
                    const defaultStart = cat.defaultStart;
                    const defaultEnd = cat.defaultEnd;

                    return (
                      <div
                        key={cat.title}
                        className="bg-white border-2 border-[#7c4831]/25 hover:border-[#7c4831]/40 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4 flex flex-col justify-between transition-all"
                      >
                        <div className="space-y-4">
                          <div className="border-b-2 border-stone-150 pb-2.5 flex justify-between items-center bg-stone-50/70 -mx-4 -mt-4 sm:-mx-5 sm:-mt-5 p-3.5 sm:p-4 rounded-t-2xl">
                            <h4 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[#7c4831]">{cat.title}</h4>
                            <span className={`pill text-[9px] sm:text-[10px] font-black uppercase border-2 px-2.5 py-0.5 rounded-full ${diff >= 0 ? "bg-emerald-50 text-emerald-800 border-emerald-300" : "bg-rose-50 text-rose-800 border-rose-300"}`}>
                              {currentCount} / {requiredCount} Nhân viên
                            </span>
                          </div>

                          <div className="space-y-2.5">
                            {scheds.length === 0 ? (
                              <div className="p-3.5 rounded-xl bg-stone-50 border border-dashed border-stone-250 text-center text-xs font-bold text-stone-400 italic">
                                Chưa xếp nhân sự nào ca này.
                              </div>
                            ) : (
                              scheds.map((s: any) => {
                                const staff = staffOnly.find((st: any) => st.id === s.userId);
                                return (
                                  <div
                                    key={s.id}
                                    className="p-3 bg-stone-50/80 border-2 border-stone-200/90 hover:border-[#7c4831]/40 rounded-xl shadow-xs transition-all space-y-1.5"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="space-y-1">
                                        <span className="font-black uppercase text-xs sm:text-sm text-[#4B3621] block tracking-tight">
                                          {s.staffName || staff?.fullName || "Nhân viên"}
                                        </span>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="text-[11px] sm:text-xs font-mono font-bold text-stone-700 bg-white px-2 py-0.5 rounded-md border border-stone-250 flex items-center gap-1 shadow-2xs">
                                            <Clock className="w-3 h-3 text-stone-500" />
                                            {s.startTime} - {s.endTime}
                                          </span>
                                          {s.isSecurity && (
                                            <span className="text-[9.5px] font-black uppercase text-blue-900 bg-blue-100/90 px-1.5 py-0.5 rounded border border-blue-300">
                                              🛡️ Bảo vệ
                                            </span>
                                          )}
                                          {s.isNightShift && (
                                            <span className="text-[9.5px] font-black uppercase text-purple-900 bg-purple-100/90 px-1.5 py-0.5 rounded border border-purple-300">
                                              🌙 Ca khuya
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      {/* Direct Action Buttons: Sửa & Xóa (Ẩn khi ở Chế độ Chụp) */}
                                      <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingCell({
                                                scheduleId: s.id,
                                                userId: s.userId,
                                                userName: s.staffName || staff?.fullName || "Nhân viên",
                                                date: selectedDayDetail,
                                                dateLabel: selectedDayDetail.split('-').reverse().join('/')
                                              });
                                              setCellIsOff(false);
                                              setCellStartTime(s.startTime);
                                              setCellEndTime(s.endTime);
                                              setCellIsSecurity(!!s.isSecurity);
                                              setCellIsNightShift(!!s.isNightShift);
                                              const hasAtt = !!(s.clockedIn || s.checkInTime);
                                              setCellHasExistingAtt(hasAtt);
                                              setCellRecordAttendance(hasAtt);
                                              setCellCustomTimes(false);
                                              setCellCheckInTime(s.checkInTime ? s.checkInTime.slice(0, 5) : s.startTime);
                                              setCellCheckOutTime(s.checkOutTime ? s.checkOutTime.slice(0, 5) : s.endTime);
                                              setCellNote(hasAtt ? "Điều chỉnh chấm công" : "Xếp ca trực");
                                            }}
                                            className="px-2 py-1 text-xs font-black text-[#7c4831] bg-white hover:bg-amber-50 border border-stone-300 hover:border-[#7c4831]/50 rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                                            title="Sửa ca làm việc này"
                                          >
                                            <Edit3 className="w-3.5 h-3.5 text-[#7c4831]" />
                                            <span>Sửa</span>
                                          </button>

                                          <button
                                            type="button"
                                            onClick={async (e) => {
                                              e.stopPropagation();
                                              await handleDeleteSchedule(s.id);
                                            }}
                                            className="px-2 py-1 text-xs font-black text-rose-700 bg-white hover:bg-rose-50 border border-rose-300 rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                                            title="Xóa ca trực này"
                                          >
                                            <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                                            <span>Xóa</span>
                                          </button>
                                        </div>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>

                        <div className="space-y-3.5 pt-3 border-t-2 border-stone-150 mt-auto">
                            {/* Candidates list for quick assign */}
                            {availableCandidates.length > 0 && (
                              <div className="space-y-2">
                                <span className="text-[10px] sm:text-[11px] font-black uppercase text-[#7c4831] tracking-wider block">
                                  Nhân sự rảnh khả dụng ({availableCandidates.length}):
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {availableCandidates.map((cand: any) => {
                                    const candAvail = devAvailsList.find((a: any) => a.userId === cand.id && a.date === selectedDayDetail && isShiftInTimeSlot(a.startTime, a.endTime, cat.startHour, cat.endHour));
                                    const timeRangeStr = candAvail ? `${candAvail.startTime}-${candAvail.endTime}` : "";
                                    return (
                                      <button
                                        key={cand.id}
                                        type="button"
                                        onClick={() => handleQuickAssign(cand.id, selectedDayDetail, candAvail?.startTime || defaultStart, candAvail?.endTime || defaultEnd)}
                                        className="bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-2 border-emerald-300 px-3 py-1.5 rounded-xl text-xs font-black uppercase flex items-center gap-1.5 transition-all cursor-pointer shadow-xs active:scale-95"
                                        title="Click xếp ca nhanh"
                                      >
                                        <Plus className="w-3.5 h-3.5 text-emerald-700 stroke-[3]" />
                                        <span>{cand.fullName}</span>
                                        {timeRangeStr && <span className="text-emerald-700 font-bold opacity-80">({timeRangeStr})</span>}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Custom Assign Form inline */}
                            <div className="bg-[#FAF9F6] border-2 border-stone-200/90 p-3 rounded-2xl space-y-2.5 shadow-2xs">
                              <span className="text-[10px] sm:text-[11px] font-black uppercase text-[#7c4831] tracking-wider block">
                                Xếp ca tùy chỉnh:
                              </span>

                              {/* Box tìm kiếm nhân viên */}
                              <div className="relative">
                                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                  type="text"
                                  placeholder="Tìm nhanh tên nhân viên..."
                                  value={dailyStaffSearches[prefixId] || ""}
                                  onChange={e => setDailyStaffSearches(prev => ({ ...prev, [prefixId]: e.target.value }))}
                                  style={{ paddingLeft: "2.25rem", paddingRight: "2rem" }}
                                  className="w-full py-1.5 text-xs font-semibold bg-white border border-stone-250 rounded-xl focus:border-[#7c4831] focus:outline-none placeholder:text-stone-400"
                                />
                                {dailyStaffSearches[prefixId] && (
                                  <button
                                    type="button"
                                    onClick={() => setDailyStaffSearches(prev => ({ ...prev, [prefixId]: "" }))}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs font-black cursor-pointer p-0.5"
                                  >
                                    ✕
                                  </button>
                                )}
                              </div>

                              <div className="grid grid-cols-2 gap-2">
                                <select
                                  id={`assign-staff-${prefixId}`}
                                  className="select text-xs font-bold py-1.5 px-2 border-2 border-stone-200 bg-white rounded-xl col-span-2"
                                  defaultValue=""
                                >
                                  <option value="">-- Chọn nhân sự --</option>
                                  {[...staffOnly]
                                    .filter((s: any) => {
                                      const q = (dailyStaffSearches[prefixId] || "").trim().toLowerCase();
                                      if (!q) return true;
                                      return (s.fullName || "").toLowerCase().includes(q) || (s.phoneNumber || s.phone || "").includes(q);
                                    })
                                    .sort((a: any, b: any) => {
                                      const aAvail = devAvailsList.some((av: any) => av.userId === a.id && av.date === selectedDayDetail && !av.isOff) ? 1 : 0;
                                      const bAvail = devAvailsList.some((av: any) => av.userId === b.id && av.date === selectedDayDetail && !av.isOff) ? 1 : 0;
                                      return bAvail - aAvail;
                                    })
                                    .map((s: any) => {
                                      const isAvail = devAvailsList.some((a: any) => a.userId === s.id && a.date === selectedDayDetail && !a.isOff);
                                      return (
                                        <option key={s.id} value={s.id}>
                                          {isAvail ? "⭐ " : ""}{s.fullName}
                                        </option>
                                      );
                                    })}
                                </select>

                                <div className="space-y-0.5">
                                  <span className="text-[9px] font-bold text-stone-500 block uppercase">Bắt đầu:</span>
                                  <input
                                    type="time"
                                    id={`assign-start-${prefixId}`}
                                    defaultValue={defaultStart}
                                    className="input text-xs font-semibold py-1.5 px-2 border-2 border-stone-200 bg-white rounded-xl w-full"
                                  />
                                </div>

                                <div className="space-y-0.5">
                                  <span className="text-[9px] font-bold text-stone-500 block uppercase">Kết thúc:</span>
                                  <input
                                    type="time"
                                    id={`assign-end-${prefixId}`}
                                    defaultValue={defaultEnd}
                                    className="input text-xs font-semibold py-1.5 px-2 border-2 border-stone-200 bg-white rounded-xl w-full"
                                  />
                                </div>
                              </div>

                              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1.5 py-1">
                                <label className="flex items-center gap-1.5 cursor-pointer text-[10px] sm:text-[11px] font-extrabold text-blue-900">
                                  <input
                                    type="checkbox"
                                    id={`assign-security-${prefixId}`}
                                    className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4"
                                  />
                                  <span>🛡️ Trực bảo vệ (+{Number(securityAllowancePerHour || 2000).toLocaleString("vi-VN")}đ/h)</span>
                                </label>
                                <label className="flex items-center gap-1.5 cursor-pointer text-[10px] sm:text-[11px] font-extrabold text-purple-900">
                                  <input
                                    type="checkbox"
                                    id={`assign-night-${prefixId}`}
                                    className="rounded text-purple-600 focus:ring-purple-500 w-4 h-4"
                                  />
                                  <span>🌙 Ca khuya (+{Number(nightAllowancePerHour || 5000).toLocaleString("vi-VN")}đ/h)</span>
                                </label>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  const staffSelect = document.getElementById(`assign-staff-${prefixId}`) as HTMLSelectElement;
                                  const startInput = document.getElementById(`assign-start-${prefixId}`) as HTMLInputElement;
                                  const endInput = document.getElementById(`assign-end-${prefixId}`) as HTMLInputElement;
                                  const secCheck = document.getElementById(`assign-security-${prefixId}`) as HTMLInputElement;
                                  const nightCheck = document.getElementById(`assign-night-${prefixId}`) as HTMLInputElement;
                                  if (staffSelect && staffSelect.value) {
                                    handleQuickAssign(staffSelect.value, selectedDayDetail, startInput.value, endInput.value, secCheck ? secCheck.checked : false, nightCheck ? nightCheck.checked : false);
                                    staffSelect.value = "";
                                    if (secCheck) secCheck.checked = false;
                                    if (nightCheck) nightCheck.checked = false;
                                  } else {
                                    alert("Vui lòng chọn nhân sự!");
                                  }
                                }}
                                className="btn btn-primary w-full py-2 text-xs font-black uppercase tracking-wider cursor-pointer shadow-xs active:scale-98"
                              >
                                Xếp Ca Tùy Chọn
                              </button>
                            </div>

                            <div>
                              {diff < 0 ? (
                                <div className="p-2.5 bg-rose-50 border-2 border-rose-200 text-rose-700 rounded-xl text-xs font-bold flex items-center gap-1.5">
                                  <span>⚠️</span>
                                  <span>Thiếu {Math.abs(diff)} nhân sự ca này!</span>
                                </div>
                              ) : (
                                <div className="p-2.5 bg-emerald-50 border-2 border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-1.5">
                                  <span>✅</span>
                                  <span>Đủ chỉ tiêu nhân sự.</span>
                                </div>
                              )}
                            </div>
                          </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        )}

        {/* MODAL: LOG GIỜ LÀM BÙ / TĂNG CA ĐỘT XUẤT */}
        ﻿        {showManualLogModal && (() => {
          const selectedStaff = staffList.find((s: any) => s.id === manualStaffId);
          const hourlyRate = selectedStaff?.hourlyWage || 25000;
          
          const calcDuration = (start: string, end: string) => {
            if (!start || !end) return 0;
            const [sh, sm] = start.split(":").map(Number);
            let [eh, em] = end.split(":").map(Number);
            if (eh < sh) eh += 24;
            const m = (eh * 60 + em) - (sh * 60 + sm);
            if (m <= 0) return 0;
            // Tính theo số giờ thực tế (hỗ trợ số giờ lẻ/nửa ca)
            return Math.round((m / 60) * 100) / 100;
          };

          const isSchedule = manualLogMode === "schedule";
          const workHours = (!isSchedule && manualCustomTimes)
            ? calcDuration(manualCheckInTime, manualCheckOutTime)
            : calcDuration(manualStartTime, manualEndTime);

          const estPay = Math.round(workHours * hourlyRate);

          return (
            <ModalPortal>
              <div 
                className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
                onClick={() => setShowManualLogModal(false)}
              >
                <div 
                  className="bg-white rounded-3xl p-5 sm:p-6 w-full max-w-lg shadow-2xl border border-gray-100 anim-scaleIn space-y-4 my-auto max-h-[92vh] flex flex-col"
                  onClick={e => e.stopPropagation()}
                >
                  {/* Header */}
                  <div className="flex justify-between items-center border-b border-gray-100 pb-3 shrink-0">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-9 h-9 rounded-2xl flex items-center justify-center font-bold ${
                        isSchedule ? "bg-[#7c4831]/10 text-[#7c4831]" : "bg-amber-500/10 text-amber-700"
                      }`}>
                        {isSchedule ? <Calendar size={20} /> : <Clock size={20} />}
                      </div>
                      <div>
                        <h3 className="text-sm font-black uppercase tracking-tight text-[#7c4831]">
                          {isSchedule ? "Xếp Ca Trực Cho Nhân Viên" : "Chấm Công Bù & Thêm Giờ Làm"}
                        </h3>
                        <p className="text-[10.5px] text-gray-500 font-semibold">
                          {isSchedule 
                            ? "Lên lịch phân công ca làm việc (Nhân viên sẽ tự bấm chấm công khi vào ca)" 
                            : "Bù công khi quên bấm máy hoặc ghi nhận ca làm thêm đã diễn ra"}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowManualLogModal(false)}
                      className="text-gray-400 hover:text-gray-700 hover:bg-gray-100 p-2 rounded-xl transition-all cursor-pointer shrink-0"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  {/* Chế độ chuyển đổi Tab: Xếp ca vs Chấm bù */}
                  <div className="flex bg-[#FAF9F6] p-1 rounded-2xl border border-gray-200 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setManualLogMode("schedule");
                        setManualRecordAttendance(false);
                        if (manualNote === "Quên chấm công") setManualNote("");
                      }}
                      className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-black uppercase transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        isSchedule
                          ? "bg-[#7c4831] text-white shadow-xs"
                          : "text-gray-500 hover:text-gray-900"
                      }`}
                    >
                      <Calendar size={13} />
                      <span>Xếp ca trực (Lên lịch)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setManualLogMode("attendance");
                        setManualRecordAttendance(true);
                        if (!manualNote) setManualNote("Quên chấm công");
                      }}
                      className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-black uppercase transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        !isSchedule
                          ? "bg-amber-700 text-white shadow-xs"
                          : "text-gray-500 hover:text-gray-900"
                      }`}
                    >
                      <Clock size={13} />
                      <span>Chấm công bù (Đã làm)</span>
                    </button>
                  </div>

                  <form onSubmit={handleManualLogSubmit} className="space-y-4 text-xs font-semibold text-[#4B3621] overflow-y-auto pr-1 flex-grow">
                    {/* 1. Chọn Nhân viên */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[10.5px] font-black uppercase text-gray-500 tracking-wider block">
                          {isSchedule ? "1. Nhân viên được phân ca *" : "1. Nhân viên nhận công *"}
                        </label>
                        {manualStaffSearch && (
                          <button
                            type="button"
                            onClick={() => setManualStaffSearch("")}
                            className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                          >
                            ✕ Xóa tìm
                          </button>
                        )}
                      </div>

                      {/* Box tìm kiếm nhân viên */}
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          placeholder="Gõ tìm nhanh tên nhân viên..."
                          value={manualStaffSearch}
                          onChange={e => setManualStaffSearch(e.target.value)}
                          style={{ paddingLeft: "2.25rem", paddingRight: "2rem" }}
                          className="w-full py-2 text-xs font-semibold bg-white border-2 border-stone-200 rounded-xl focus:border-[#7c4831] focus:outline-none transition-all placeholder:text-stone-400"
                        />
                        {manualStaffSearch && (
                          <button
                            type="button"
                            onClick={() => setManualStaffSearch("")}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs font-black cursor-pointer p-0.5"
                          >
                            ✕
                          </button>
                        )}
                      </div>

                      <select
                        required
                        value={manualStaffId}
                        onChange={e => setManualStaffId(e.target.value)}
                        className="input w-full text-xs font-bold bg-[#FAF9F6] border-2 border-stone-200 py-2.5 rounded-xl cursor-pointer"
                      >
                        <option value="">-- Bấm chọn nhân viên --</option>
                        {[...staffList]
                          .filter((s: any) => {
                            if (!manualStaffSearch.trim()) return true;
                            const q = manualStaffSearch.trim().toLowerCase();
                            const name = (s.fullName || "").toLowerCase();
                            const phone = (s.phoneNumber || s.phone || "").toLowerCase();
                            return name.includes(q) || phone.includes(q);
                          })
                          .sort((a: any, b: any) => {
                            const aAvail = devAvailsList.some((av: any) => av.userId === a.id && av.date === manualDate && !av.isOff) ? 1 : 0;
                            const bAvail = devAvailsList.some((av: any) => av.userId === b.id && av.date === manualDate && !av.isOff) ? 1 : 0;
                            return bAvail - aAvail;
                          })
                          .map((s: any) => {
                            const isAvail = devAvailsList.some((a: any) => a.userId === s.id && a.date === manualDate && !a.isOff);
                            return (
                              <option key={s.id} value={s.id}>
                                {isAvail ? "⭐ " : ""}{s.fullName}
                              </option>
                            );
                          })}
                      </select>
                    </div>

                    {/* 2. Ngày làm việc */}
                    <div className="space-y-1.5">
                      <label className="text-[10.5px] font-black uppercase text-gray-500 tracking-wider block">
                        2. Ngày làm việc *
                      </label>
                      <input
                        type="date"
                        required
                        value={manualDate}
                        onChange={e => setManualDate(e.target.value)}
                        className="input w-full text-xs font-bold bg-[#FAF9F6] border-gray-200 py-2.5 rounded-xl"
                      />
                    </div>

                    {/* 3. Khung giờ ca */}
                    <div className="space-y-2.5 p-3.5 bg-[#FAF9F6] border border-gray-200/80 rounded-2xl">
                      <div className="flex items-center justify-between">
                        <span className="text-[10.5px] font-black uppercase text-[#7c4831] tracking-wider flex items-center gap-1.5">
                          <Calendar size={14} /> 3. {isSchedule ? "Khung giờ ca trực *" : "Thời gian làm việc *"}
                        </span>
                        <span className="text-[10px] text-gray-400 font-bold">Khung giờ ca</span>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-[9px] font-extrabold text-gray-500 uppercase block">Từ lúc:</label>
                          <input
                            type="time"
                            required
                            value={manualStartTime}
                            onChange={e => {
                              setManualStartTime(e.target.value);
                              if (!manualCustomTimes) setManualCheckInTime(e.target.value);
                            }}
                            className="input w-full text-xs font-bold bg-white border-gray-200"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[9px] font-extrabold text-gray-500 uppercase block">Đến lúc:</label>
                          <input
                            type="time"
                            required
                            value={manualEndTime}
                            onChange={e => {
                              setManualEndTime(e.target.value);
                              if (!manualCustomTimes) setManualCheckOutTime(e.target.value);
                            }}
                            className="input w-full text-xs font-bold bg-white border-gray-200"
                          />
                        </div>
                      </div>

                      {/* Chọn nhanh ca mẫu */}
                      <div className="space-y-1.5 pt-2">
                        <span className="text-[10px] font-black text-stone-500 uppercase tracking-wider block">Chọn nhanh ca mẫu:</span>
                        <div className="flex flex-wrap gap-2">
                          {[
                            { label: "Ca Sáng (06 - 12)", start: "06:00", end: "12:00" },
                            { label: "Ca Chiều (12 - 18)", start: "12:00", end: "18:00" },
                            { label: "Ca Tối (18 - 00)", start: "18:00", end: "00:00" },
                            { label: "Ca Khuya (00 - 06)", start: "00:00", end: "06:00" },
                            { label: "Ca 8h (08 - 16)", start: "08:00", end: "16:00" },
                            { label: "+2h Tăng ca (16 - 18)", start: "16:00", end: "18:00" }
                          ].map(p => (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => {
                                setManualStartTime(p.start);
                                setManualEndTime(p.end);
                                if (!manualCustomTimes) {
                                  setManualCheckInTime(p.start);
                                  setManualCheckOutTime(p.end);
                                }
                              }}
                              className="text-xs font-black py-2 px-3 rounded-xl border-2 border-stone-200 bg-white hover:bg-amber-50 hover:border-[#7c4831]/40 text-[#4B3621] transition-all cursor-pointer shadow-xs active:scale-95"
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Phân công làm Bảo vệ */}
                      <div className="p-3 bg-blue-50/50 border border-blue-200/80 rounded-2xl flex items-center justify-between gap-3">
                        <div>
                          <span className="text-[11px] font-extrabold text-blue-950 flex items-center gap-1.5">
                            🛡️ Phân công làm Bảo vệ trong ca
                          </span>
                          <span className="text-[9.5px] text-blue-800/80 font-semibold block mt-0.5">
                            Cộng thêm +{Number(securityAllowancePerHour || 2000).toLocaleString("vi-VN")}đ/giờ vào lương ca làm việc
                          </span>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer shrink-0">
                          <input
                            type="checkbox"
                            checked={manualIsSecurity}
                            onChange={e => setManualIsSecurity(e.target.checked)}
                            className="sr-only peer"
                          />
                          <div className="w-10 h-5.5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4.5 after:w-4.5 after:transition-all peer-checked:bg-blue-600"></div>
                        </label>
                      </div>

                      {/* Phân công làm Ca khuya */}
                      <div className="p-3 bg-purple-50/50 border border-purple-200/80 rounded-2xl flex items-center justify-between gap-3">
                        <div>
                          <span className="text-[11px] font-extrabold text-purple-950 flex items-center gap-1.5">
                            🌙 Phân công làm Ca khuya
                          </span>
                          <span className="text-[9.5px] text-purple-800/80 font-semibold block mt-0.5">
                            Cộng thêm +{Number(nightAllowancePerHour || 5000).toLocaleString("vi-VN")}đ/giờ vào lương ca làm việc
                          </span>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer shrink-0">
                          <input
                            type="checkbox"
                            checked={manualIsNightShift}
                            onChange={e => setManualIsNightShift(e.target.checked)}
                            className="sr-only peer"
                          />
                          <div className="w-10 h-5.5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4.5 after:w-4.5 after:transition-all peer-checked:bg-purple-600"></div>
                        </label>
                      </div>

                      {/* Bảng tính chi tiết lương ca trực trực quan */}
                      {(() => {
                        const selectedStaff = staffList.find((u: any) => u.id === manualStaffId);
                        const staffName = selectedStaff?.fullName || "Nhân viên";
                        const defaultWage = selectedStaff?.hourlyWage || 25000;
                        const baseWage = getStaffHourlyWageForDateClient(manualStaffId, manualDate, defaultWage);
                        const secRate = manualIsSecurity ? (Number(securityAllowancePerHour) || 2000) : 0;
                        const nightRate = manualIsNightShift ? (Number(nightAllowancePerHour) || 5000) : 0;
                        const totalHourly = baseWage + secRate + nightRate;

                        let durHours = 0;
                        if (manualStartTime && manualEndTime) {
                          const [sh, sm] = manualStartTime.split(":").map(Number);
                          let [eh, em] = manualEndTime.split(":").map(Number);
                          if (eh < sh) eh += 24;
                          const mins = (eh * 60 + em) - (sh * 60 + sm);
                          durHours = Math.max(0, Math.round(mins / 60));
                        }

                        return (
                          <div className="p-3 bg-[#FAF9F6] border border-[#7c4831]/20 rounded-2xl space-y-2">
                            <div className="flex justify-between items-center text-xs font-black text-[#7c4831]">
                              <span>Dự tính mức lương ca:</span>
                              <span className="text-sm font-black text-[#7c4831]">{totalHourly.toLocaleString("vi-VN")}đ/giờ</span>
                            </div>
                            <div className="text-[10px] text-[#4B3621]/80 space-y-1">
                              <div className="flex justify-between">
                                <span>• Lương theo thời kỳ ({staffName}):</span>
                                <span className="font-bold">{baseWage.toLocaleString("vi-VN")}đ/h</span>
                              </div>
                              {manualIsSecurity && (
                                <div className="flex justify-between text-blue-800 font-bold">
                                  <span>• Phụ cấp bảo vệ:</span>
                                  <span>+{secRate.toLocaleString("vi-VN")}đ/h</span>
                                </div>
                              )}
                              {manualIsNightShift && (
                                <div className="flex justify-between text-purple-800 font-bold">
                                  <span>• Phụ cấp ca khuya:</span>
                                  <span>+{nightRate.toLocaleString("vi-VN")}đ/h</span>
                                </div>
                              )}
                              {durHours > 0 && (
                                <div className="flex justify-between pt-1.5 border-t border-gray-200/80 font-black text-xs text-[#7c4831]">
                                  <span>Tổng tiền công ca ({durHours}h):</span>
                                  <span>{(totalHourly * durHours).toLocaleString("vi-VN")}đ</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Tùy chỉnh giờ vào / ra riêng (CHỈ HIỂN THỊ KHI CHẤM CÔNG BÙ) */}
                      {!isSchedule && (
                        <div className="pt-2 border-t border-gray-200/60">
                          <button
                            type="button"
                            onClick={() => {
                              const next = !manualCustomTimes;
                              setManualCustomTimes(next);
                              if (!next) {
                                setManualCheckInTime(manualStartTime);
                                setManualCheckOutTime(manualEndTime);
                              }
                            }}
                            className="text-[10px] font-bold text-[#7c4831] hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <Settings size={12} />
                            {manualCustomTimes
                              ? "Thu gọn (Dùng giờ ca làm giờ chấm công)"
                              : "Tùy chỉnh giờ vào / ra thực tế (nếu nhân viên đi trễ hoặc về sớm)"}
                          </button>

                          {manualCustomTimes && (
                            <div className="mt-2.5 p-3 bg-white border border-amber-200 rounded-xl space-y-2 anim-fadeIn">
                              <span className="text-[9px] font-extrabold uppercase text-amber-800 block">
                                ⏱ Giờ thực tế nhân viên có mặt tại quán:
                              </span>
                              <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                  <label className="text-[8.5px] font-bold text-gray-500 uppercase block">Vào ca:</label>
                                  <input
                                    type="time"
                                    value={manualCheckInTime}
                                    onChange={e => setManualCheckInTime(e.target.value)}
                                    className="input w-full text-xs font-semibold bg-[#FAF9F6] border-gray-200"
                                  />
                                </div>
                                <div>
                                  <label className="text-[8.5px] font-bold text-gray-500 uppercase block">Ra ca:</label>
                                  <input
                                    type="time"
                                    value={manualCheckOutTime}
                                    onChange={e => setManualCheckOutTime(e.target.value)}
                                    className="input w-full text-xs font-semibold bg-[#FAF9F6] border-gray-200"
                                  />
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Thẻ tóm tắt thông tin: Khác nhau giữa Xếp ca và Chấm công bù */}
                    {isSchedule ? (
                      <div className="p-3 bg-blue-50 border border-blue-200/80 rounded-2xl flex items-center justify-between text-blue-900 shadow-xs">
                        <div className="flex items-center gap-2.5">
                          <Calendar size={18} className="text-blue-600 shrink-0" />
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-black text-xs">
                                {workHours} giờ dự kiến
                              </span>
                              <span className="text-[9px] bg-blue-600 text-white font-black px-1.5 py-0.2 rounded-md uppercase">
                                Lịch trực sắp tới
                              </span>
                            </div>
                            <span className="text-[10px] text-blue-700 font-semibold block mt-0.5">
                              ⚪ Ca trực lưu ở trạng thái chưa chấm công. Nhân viên sẽ tự bấm điểm danh trên máy khi vào ca.
                            </span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 bg-emerald-50 border border-emerald-200/80 rounded-2xl flex items-center justify-between text-emerald-900 shadow-xs">
                        <div className="flex items-center gap-2.5">
                          <CheckCircle size={18} className="text-emerald-600 shrink-0" />
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-black text-xs">
                                {workHours} giờ công
                              </span>
                              <span className="text-[9px] bg-emerald-600 text-white font-black px-1.5 py-0.2 rounded-md uppercase">
                                Tính vào lương
                              </span>
                            </div>
                            <span className="text-[10px] text-emerald-700 font-semibold block mt-0.5">
                              ✓ Tự động xóa phạt đi trễ • Cộng đủ công
                            </span>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-[9px] font-bold text-emerald-700 block uppercase">Lương dự tính:</span>
                          <span className="text-xs font-black text-emerald-900 font-mono">
                            +{estPay.toLocaleString("vi-VN")}đ
                          </span>
                        </div>
                      </div>
                    )}

                    {/* 4. Ghi chú / Lý do */}
                    <div className="space-y-1.5">
                      <label className="text-[10.5px] font-black uppercase text-gray-500 tracking-wider block">
                        {isSchedule ? "4. Ghi chú phân ca (tùy chọn)" : "4. Lý do chấm công bù *"}
                      </label>
                      <div className="flex gap-1.5 flex-wrap">
                        {(isSchedule 
                          ? ["Pha chế chính", "Thu ngân / Order", "Phục vụ bàn", "Hỗ trợ ca"] 
                          : ["Quên chấm công", "Tăng ca làm thêm", "Lỗi GPS / Điện thoại", "Đổi ca trực"]
                        ).map(r => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setManualNote(r)}
                            className={"text-[9.5px] font-bold py-1 px-2.5 rounded-lg border transition-all cursor-pointer " + (manualNote === r ? "bg-[#7c4831] text-white border-[#7c4831] shadow-xs" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50")}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        required={!isSchedule}
                        value={manualNote}
                        onChange={e => setManualNote(e.target.value)}
                        placeholder={isSchedule ? "Nhập ghi chú phân ca (ví dụ: Pha chế chính, Ca thêm...)" : "Nhập lý do chi tiết..."}
                        className="input w-full text-xs font-semibold bg-[#FAF9F6] border-gray-200 py-2 rounded-xl mt-1"
                      />
                    </div>

                    {/* Nút bấm */}
                    <div className="flex gap-2.5 pt-3 border-t border-gray-100 shrink-0">
                      <button
                        type="submit"
                        disabled={manualSubmitting}
                        className="btn btn-primary flex-grow text-xs py-3 font-black uppercase tracking-wider bg-[#7c4831] hover:bg-[#623723] text-white rounded-xl cursor-pointer disabled:opacity-50 shadow-sm"
                      >
                        {manualSubmitting 
                          ? (isSchedule ? "Đang lưu ca trực..." : "Đang lưu...") 
                          : (isSchedule ? "✓ Lưu Ca Trực" : "✓ Lưu Chấm Công")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowManualLogModal(false)}
                        className="btn btn-ghost text-xs py-3 font-bold px-5 border border-gray-200 rounded-xl cursor-pointer"
                      >
                        Hủy
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </ModalPortal>
          );
        })()}

        {/* CELL QUICK EDIT MODAL */}
        {editingCell && (() => {
          const cellStaff = staffList.find((s: any) => s.id === editingCell.userId);
          const defaultCellWage = cellStaff?.hourlyWage || 25000;
          const cellWage = getStaffHourlyWageForDateClient(editingCell.userId, editingCell.date, defaultCellWage);
          
          const calcMins = (start: string, end: string) => {
            if (!start || !end) return 0;
            const [sh, sm] = start.split(":").map(Number);
            let [eh, em] = end.split(":").map(Number);
            if (eh < sh) eh += 24;
            return (eh * 60 + em) - (sh * 60 + sm);
          };

          const schedMins = calcMins(cellStartTime, cellEndTime);
          // Tối thiểu làm được 30p mới làm tròn lên 1h (ví dụ 5.5h -> 6h, 5.4h -> 5h)
          const schedHours = Math.max(0, Math.round(schedMins / 60));
          const schedPay = Math.round(schedHours * cellWage);

          return (
            <ModalPortal>
              <div 
                className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
                onClick={() => setEditingCell(null)}
              >
                <div 
                  className="bg-white rounded-3xl p-5 sm:p-6 w-full max-w-md shadow-2xl border border-gray-100 anim-scaleIn space-y-4 my-auto max-h-[92vh] flex flex-col"
                  onClick={e => e.stopPropagation()}
                >
                  {/* Header */}
                  <div className="flex justify-between items-center border-b border-gray-100 pb-3 shrink-0">
                    <div>
                      <h3 className="text-sm font-black uppercase tracking-tight text-[#7c4831] flex items-center gap-1.5">
                        <Calendar size={16} /> Xếp Ca & Chấm Công
                      </h3>
                      <p className="text-[10.5px] text-gray-500 font-semibold mt-0.5">
                        {editingCell.userName} • {editingCell.dateLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingCell(null)}
                      className="text-gray-400 hover:text-gray-700 hover:bg-gray-100 p-1.5 rounded-xl transition-all cursor-pointer shrink-0"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="space-y-3.5 text-xs text-[#4B3621] font-semibold overflow-y-auto pr-1 flex-grow">
                    {/* 1. Chọn Trạng thái: Có ca hay Nghỉ */}
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-black uppercase text-gray-500 tracking-wider block">
                        Trạng thái ca trực:
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setCellIsOff(false)}
                          className={"py-2.5 px-3 rounded-xl border text-xs font-black uppercase flex items-center justify-center gap-1.5 transition-all cursor-pointer " + (!cellIsOff ? "bg-[#7c4831] text-white border-[#7c4831] shadow-xs" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50")}
                        >
                          <Clock size={14} /> Có ca làm việc
                        </button>
                        <button
                          type="button"
                          onClick={() => setCellIsOff(true)}
                          className={"py-2.5 px-3 rounded-xl border text-xs font-black uppercase flex items-center justify-center gap-1.5 transition-all cursor-pointer " + (cellIsOff ? "bg-rose-600 text-white border-rose-600 shadow-xs" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50")}
                        >
                          <X size={14} /> Cho nghỉ (OFF)
                        </button>
                      </div>
                    </div>

                    {!cellIsOff ? (
                      <div className="space-y-3 pt-1">
                        {/* 2. Giờ ca làm việc */}
                        <div className="p-3 bg-[#FAF9F6] border border-gray-200 rounded-2xl space-y-2">
                          <span className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">
                            Giờ ca trực:
                          </span>
                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="text-[8.5px] font-bold text-gray-500 uppercase block">Từ lúc:</label>
                              <input
                                type="time"
                                value={cellStartTime}
                                onChange={e => {
                                  setCellStartTime(e.target.value);
                                  if (!cellCustomTimes) setCellCheckInTime(e.target.value);
                                }}
                                className="input w-full text-xs font-bold bg-white border-gray-200"
                              />
                            </div>
                            <div>
                              <label className="text-[8.5px] font-bold text-gray-500 uppercase block">Đến lúc:</label>
                              <input
                                type="time"
                                value={cellEndTime}
                                onChange={e => {
                                  setCellEndTime(e.target.value);
                                  if (!cellCustomTimes) setCellCheckOutTime(e.target.value);
                                }}
                                className="input w-full text-xs font-bold bg-white border-gray-200"
                              />
                            </div>
                          </div>

                          {/* Ca rảnh của nhân viên */}
                          {(() => {
                            const avails = devAvailsList.filter((a: any) => a.userId === editingCell.userId && a.date === editingCell.date);
                            if (avails.length > 0) {
                              return (
                                <div className="pt-2 border-t border-gray-200 space-y-1.5">
                                  <span className="text-[10px] font-black text-emerald-900 uppercase tracking-wider block">
                                    Nhân viên rảnh ngày này:
                                  </span>
                                  <div className="flex flex-wrap gap-2">
                                    {avails.map((a: any) => (
                                      <button
                                        key={a.id}
                                        type="button"
                                        onClick={() => {
                                          setCellStartTime(a.startTime);
                                          setCellEndTime(a.endTime);
                                          setCellCheckInTime(a.startTime);
                                          setCellCheckOutTime(a.endTime);
                                        }}
                                        className="text-xs font-black py-2 px-3.5 rounded-xl bg-emerald-50 text-emerald-900 border-2 border-emerald-300 hover:bg-emerald-100 shadow-xs cursor-pointer active:scale-95 flex items-center gap-1.5"
                                      >
                                        ✓ Chọn {a.startTime} – {a.endTime}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          })()}

                          {/* Chọn nhanh ca mẫu */}
                          <div className="pt-2 border-t border-gray-200 space-y-1.5">
                            <span className="text-[10px] font-black text-stone-500 uppercase tracking-wider block">
                              Chọn nhanh ca mẫu:
                            </span>
                            <div className="flex flex-wrap gap-2">
                              {[
                                { label: "Ca Sáng (06 - 12)", start: "06:00", end: "12:00" },
                                { label: "Ca Chiều (12 - 18)", start: "12:00", end: "18:00" },
                                { label: "Ca Tối (18 - 00)", start: "18:00", end: "00:00" },
                                { label: "Ca Khuya (00 - 06)", start: "00:00", end: "06:00" },
                                { label: "Ca 8h (08 - 16)", start: "08:00", end: "16:00" },
                                { label: "+2h Tăng ca (16 - 18)", start: "16:00", end: "18:00" }
                              ].map(p => (
                                <button
                                  key={p.label}
                                  type="button"
                                  onClick={() => {
                                    setCellStartTime(p.start);
                                    setCellEndTime(p.end);
                                    if (!cellCustomTimes) {
                                      setCellCheckInTime(p.start);
                                      setCellCheckOutTime(p.end);
                                    }
                                  }}
                                  className="text-xs font-black py-2 px-3 rounded-xl border-2 border-stone-200 bg-white hover:bg-amber-50 hover:border-[#7c4831]/40 text-[#4B3621] transition-all cursor-pointer shadow-xs active:scale-95"
                                >
                                  {p.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* Phân công làm Bảo vệ */}
                        <div className="p-3 bg-blue-50/50 border border-blue-200/80 rounded-2xl flex items-center justify-between gap-3">
                          <div>
                            <span className="text-[11px] font-extrabold text-blue-950 flex items-center gap-1.5">
                              🛡️ Phân công làm Bảo vệ trong ca
                            </span>
                            <span className="text-[9.5px] text-blue-800/80 font-semibold block mt-0.5">
                              Cộng thêm +{Number(securityAllowancePerHour || 2000).toLocaleString("vi-VN")}đ/giờ vào lương ca làm việc
                            </span>
                          </div>
                          <label className="relative inline-flex items-center cursor-pointer shrink-0">
                            <input
                              type="checkbox"
                              checked={cellIsSecurity}
                              onChange={e => setCellIsSecurity(e.target.checked)}
                              className="sr-only peer"
                            />
                            <div className="w-10 h-5.5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4.5 after:w-4.5 after:transition-all peer-checked:bg-blue-600"></div>
                          </label>
                        </div>

                        {/* Phân công làm Ca khuya */}
                        <div className="p-3 bg-purple-50/50 border border-purple-200/80 rounded-2xl flex items-center justify-between gap-3">
                          <div>
                            <span className="text-[11px] font-extrabold text-purple-950 flex items-center gap-1.5">
                              🌙 Phân công làm Ca khuya
                            </span>
                            <span className="text-[9.5px] text-purple-800/80 font-semibold block mt-0.5">
                              Cộng thêm +{Number(nightAllowancePerHour || 5000).toLocaleString("vi-VN")}đ/giờ vào lương ca làm việc
                            </span>
                          </div>
                          <label className="relative inline-flex items-center cursor-pointer shrink-0">
                            <input
                              type="checkbox"
                              checked={cellIsNightShift}
                              onChange={e => setCellIsNightShift(e.target.checked)}
                              className="sr-only peer"
                            />
                            <div className="w-10 h-5.5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4.5 after:w-4.5 after:transition-all peer-checked:bg-purple-600"></div>
                          </label>
                        </div>

                        {/* Bảng tính chi tiết lương ca trực trực quan */}
                        {(() => {
                          const secRate = cellIsSecurity ? (Number(securityAllowancePerHour) || 2000) : 0;
                          const nightRate = cellIsNightShift ? (Number(nightAllowancePerHour) || 5000) : 0;
                          const totalHourly = cellWage + secRate + nightRate;

                          return (
                            <div className="p-3 bg-[#FAF9F6] border border-[#7c4831]/20 rounded-2xl space-y-2">
                              <div className="flex justify-between items-center text-xs font-black text-[#7c4831]">
                                <span>Dự tính mức lương ca:</span>
                                <span className="text-sm font-black text-[#7c4831]">{totalHourly.toLocaleString("vi-VN")}đ/giờ</span>
                              </div>
                              <div className="text-[10px] text-[#4B3621]/80 space-y-1">
                                <div className="flex justify-between">
                                  <span>• Lương theo thời kỳ ({editingCell.userName}):</span>
                                  <span className="font-bold">{cellWage.toLocaleString("vi-VN")}đ/h</span>
                                </div>
                                {cellIsSecurity && (
                                  <div className="flex justify-between text-blue-800 font-bold">
                                    <span>• Phụ cấp bảo vệ:</span>
                                    <span>+{secRate.toLocaleString("vi-VN")}đ/h</span>
                                  </div>
                                )}
                                {cellIsNightShift && (
                                  <div className="flex justify-between text-purple-800 font-bold">
                                    <span>• Phụ cấp ca khuya:</span>
                                    <span>+{nightRate.toLocaleString("vi-VN")}đ/h</span>
                                  </div>
                                )}
                                {schedHours > 0 && (
                                  <div className="flex justify-between pt-1.5 border-t border-gray-200/80 font-black text-xs text-[#7c4831]">
                                    <span>Tổng tiền công ca ({schedHours}h):</span>
                                    <span>{(totalHourly * schedHours).toLocaleString("vi-VN")}đ</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })()}

                        {/* 3. Chấm công & Tính lương */}
                        <div className="p-3 bg-amber-50/40 border border-amber-200/80 rounded-2xl space-y-2">
                          <span className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">
                            Chấm công & Tính lương:
                          </span>

                          <div className="space-y-1.5">
                            {/* 1. Mặc định: Chưa chấm công (Xếp ca) */}
                            <label className={"flex items-center gap-2.5 cursor-pointer p-2.5 rounded-xl border transition-all " + (!cellRecordAttendance ? "bg-white border-[#7c4831] shadow-xs" : "bg-white/60 border-gray-200 hover:border-gray-300")}>
                              <input
                                type="radio"
                                name="attMode"
                                checked={!cellRecordAttendance}
                                onChange={() => {
                                  setCellRecordAttendance(false);
                                  setCellCustomTimes(false);
                                }}
                                className="text-[#7c4831] focus:ring-[#7c4831]"
                              />
                              <div>
                                <span className="text-[11px] font-extrabold text-[#4B3621] block">
                                  ⚪ Chưa chấm công (Mặc định khi xếp ca)
                                </span>
                                <span className="text-[9.5px] text-gray-500 font-semibold block">
                                  Lên lịch ca trực. Nhân viên sẽ tự bấm điểm danh vào/ra trên điện thoại khi đến quán
                                </span>
                              </div>
                            </label>

                            {/* 2. Chấm công bù / Tính đủ công ngay */}
                            <label className={"flex items-center gap-2.5 cursor-pointer p-2.5 rounded-xl border transition-all " + (cellRecordAttendance && !cellCustomTimes ? "bg-emerald-50/70 border-emerald-400 shadow-xs" : "bg-white/60 border-gray-200 hover:border-gray-300")}>
                              <input
                                type="radio"
                                name="attMode"
                                checked={cellRecordAttendance && !cellCustomTimes}
                                onChange={() => {
                                  setCellRecordAttendance(true);
                                  setCellCustomTimes(false);
                                  setCellCheckInTime(cellStartTime);
                                  setCellCheckOutTime(cellEndTime);
                                }}
                                className="text-[#7c4831] focus:ring-[#7c4831]"
                              />
                              <div>
                                <span className="text-[11px] font-extrabold text-emerald-900 block">
                                  ✓ Chấm công bù / Tính đủ {schedHours}h công (Xóa phạt trễ)
                                </span>
                                <span className="text-[9.5px] text-emerald-700 font-semibold block">
                                  Chỉ chọn khi nhân viên quên chấm công hoặc tăng ca • Lương ca: +{schedPay.toLocaleString("vi-VN")}đ
                                </span>
                              </div>
                            </label>

                            <label className="flex items-center gap-2 cursor-pointer p-2 rounded-xl bg-white border border-gray-200 hover:border-amber-300 transition-all">
                              <input
                                type="radio"
                                name="attMode"
                                checked={cellRecordAttendance && cellCustomTimes}
                                onChange={() => {
                                  setCellRecordAttendance(true);
                                  setCellCustomTimes(true);
                                }}
                                className="text-[#7c4831] focus:ring-[#7c4831]"
                              />
                              <div>
                                <span className="text-[11px] font-bold text-[#4B3621] block">
                                  ⏱ Chỉnh giờ vào/ra riêng (nếu đi trễ / về sớm)
                                </span>
                              </div>
                            </label>
                          </div>

                          {cellRecordAttendance && cellCustomTimes && (
                            <div className="pt-2 border-t border-amber-200 space-y-2 anim-fadeIn">
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="text-[8.5px] font-bold text-gray-500 uppercase block">Giờ vào thực tế:</label>
                                  <input
                                    type="time"
                                    value={cellCheckInTime}
                                    onChange={e => setCellCheckInTime(e.target.value)}
                                    className="input w-full text-xs font-bold bg-white border-amber-300"
                                  />
                                </div>
                                <div>
                                  <label className="text-[8.5px] font-bold text-gray-500 uppercase block">Giờ ra thực tế:</label>
                                  <input
                                    type="time"
                                    value={cellCheckOutTime}
                                    onChange={e => setCellCheckOutTime(e.target.value)}
                                    className="input w-full text-xs font-bold bg-white border-amber-300"
                                  />
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* 4. Ghi chú */}
                        <div className="space-y-1">
                          <label className="text-[9px] font-bold text-gray-500 uppercase block">Ghi chú:</label>
                          <input
                            type="text"
                            value={cellNote}
                            onChange={e => setCellNote(e.target.value)}
                            placeholder="VD: Quên chấm công, tăng ca..."
                            className="input w-full text-xs font-semibold bg-[#FAF9F6] border-gray-200"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-1 anim-fadeIn">
                        <span className="text-xs font-bold text-rose-800 block">Xác nhận chuyển sang ca NGHỈ (OFF)</span>
                        <p className="text-[10.5px] text-gray-600">Ca trực và dữ liệu chấm công ngày này sẽ bị xóa khỏi lịch.</p>
                      </div>
                    )}
                  </div>

                  {/* Nút hành động */}
                  <div className="flex gap-2.5 pt-3 border-t border-gray-100 shrink-0">
                    <button
                      type="button"
                      onClick={handleQuickSaveCell}
                      className="btn btn-primary flex-grow text-xs py-2.5 font-bold uppercase tracking-wider bg-[#7c4831] hover:bg-[#623723] text-white rounded-xl cursor-pointer"
                    >
                      {cellIsOff ? "Lưu Trạng Thái OFF" : cellRecordAttendance ? "Lưu Ca & Chấm Công Bù" : "Lưu Ca Trực"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCell(null)}
                      className="btn btn-ghost text-xs py-2.5 font-bold px-4 border border-gray-200 rounded-xl cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              </div>
            </ModalPortal>
          );
        })()}

      </div>
    );
  };;
  // === PAYROLL ===
  const PayrollView = () => {
    return (
      <div className="space-y-6 anim-fadeUp text-[#4B3621]">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-gray-200/50 pb-4">
          <div>
            <h2 className="text-2xl font-black uppercase tracking-tight text-[#7c4831]">Tính Lương Nhân Sự</h2>
            <p className="text-xs font-bold text-[#7c4831]/60 uppercase mt-0.5">Tính toán tự động tiền lương, thưởng/phạt đi trễ của nhân viên chi nhánh</p>
          </div>
        </div>

        {/* Date Selector Form */}
        <div className="card space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7c4831]">Chọn thời gian</h3>
            <div className="flex items-center gap-1.5 flex-wrap">
              {recentPayrollMonths.slice(0, 2).map((m, idx) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => handleSelectPayrollMonth(m.value)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase border transition-all cursor-pointer ${
                    payrollSelectedMonth === m.value
                      ? "bg-[#7c4831] text-white border-[#7c4831]"
                      : "bg-[#FAF9F6] text-[#7c4831] border-gray-200 hover:bg-[#F4EADF]"
                  }`}
                >
                  {idx === 0 ? "Tháng này" : "Tháng trước"}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-4 items-end">
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Chọn nhanh tháng:</label>
              <select
                value={payrollSelectedMonth}
                onChange={e => handleSelectPayrollMonth(e.target.value)}
                className="input text-xs font-bold w-48 bg-[#FAF9F6] cursor-pointer"
              >
                <option value="">-- Tùy chỉnh ngày --</option>
                {recentPayrollMonths.map(m => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Từ ngày:</label>
              <input
                type="date"
                value={payrollFromDate}
                onChange={e => { setPayrollSelectedMonth(""); setPayrollFromDate(e.target.value); }}
                className="input text-xs font-semibold w-36"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Đến ngày:</label>
              <input
                type="date"
                value={payrollToDate}
                onChange={e => { setPayrollSelectedMonth(""); setPayrollToDate(e.target.value); }}
                className="input text-xs font-semibold w-36"
              />
            </div>
            <button
              onClick={() => fetchPayrollData()}
              disabled={payrollLoading}
              type="button"
              className="btn btn-primary text-xs py-2 px-4 h-9 flex items-center gap-1.5"
            >
              {payrollLoading ? <RefreshCw size={13} className="animate-spin" /> : "Tính Lương"}
            </button>
          </div>
        </div>

        {/* Payroll Table */}
        <div className="card p-0 overflow-hidden border border-gray-150 shadow-sm bg-white">
          <div className="p-2 border-b border-gray-150 mb-1 flex justify-between items-center">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#7c4831]">Bảng lương chi nhánh</span>
            <span className="text-[10px] font-semibold text-gray-500 ">Đơn vị: VNĐ</span>
          </div>

          <div className="overflow-x-auto w-full pb-4" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-x pan-y" }}>
            <table className="w-full min-w-max text-left text-xs border-collapse whitespace-nowrap">
              <thead>
                <tr className="bg-gray-50 text-[#7c4831] uppercase text-[9px] font-black tracking-wider border-b border-gray-150">
                  <th className="px-6 py-4">Tên</th>
                  <th className="px-6 py-4">Số điện thoại</th>
                  <th className="px-6 py-4 text-right">Lương/giờ</th>
                  <th className="px-6 py-4 text-right">Giờ làm</th>
                  <th className="px-6 py-4 text-right">Lương cơ bản</th>
                  <th className="px-6 py-4 text-right text-blue-900">Phụ cấp ca</th>
                  <th className="px-6 py-4 text-right text-emerald-600">Thưởng</th>
                  <th className="px-6 py-4 text-right text-red-600">Phạt</th>
                  <th className="px-6 py-4 text-right text-amber-700">Tạm ứng</th>
                  <th className="px-6 py-4 text-right font-black text-[#7c4831]">Thực nhận</th>
                  <th className="px-6 py-4 text-center font-black text-[#7c4831]">Lĩnh lương (T{getActivePayrollMonthKey().split("-")[1]})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 font-semibold text-[#4B3621]">
                {payrollList.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="p-8 text-center text-gray-400 italic">Không có dữ liệu tính lương trong khoảng thời gian này. Bấm nút "Tính Lương" để tải dữ liệu.</td>
                  </tr>
                ) : (
                  payrollList.map((p: any) => {
                    const activeMonthKey = getActivePayrollMonthKey();
                    const payoutInfo = monthlyPayrollPayouts[activeMonthKey]?.[p.userId];
                    const isPaid = !!payoutInfo?.paid;
                    const isSavingPayout = payrollPayoutSavingUserId === p.userId;
                    return (
                    <tr key={p.userId} className={`transition-colors ${isPaid ? "bg-emerald-50/30 hover:bg-emerald-50/50" : "hover:bg-gray-50/50"}`}>
                      <td className="p-4 uppercase tracking-tight font-black">{p.fullName}</td>
                      <td className="p-4  font-medium text-gray-500">{p.phoneNumber}</td>
                      <td className="p-4 text-right ">{p.hourlyWage?.toLocaleString("vi-VN")}đ</td>
                      <td className="p-4 text-right ">
                        <div className="flex items-center justify-end gap-1.5">
                          <span className="font-bold">{p.totalWorkedHours}h</span>
                          {p.details && p.details.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedShiftDetailsStaff(p);
                                setShowShiftDetailsModal(true);
                              }}
                              className="px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-800 text-[9px] font-black uppercase transition-all cursor-pointer"
                              title="Xem chi tiết từng ca làm"
                            >
                              Chi tiết
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="p-4 text-right ">{p.baseSalary?.toLocaleString("vi-VN")}đ</td>
                      <td className="p-4 text-right">
                        <div className="flex flex-col items-end gap-1">
                          <span className="font-extrabold text-blue-900">
                            +{((p.totalShiftAllowance || 0)).toLocaleString("vi-VN")}đ
                          </span>
                          <div className="flex items-center gap-1">
                            {p.securityHours > 0 && (
                              <span className="text-[9px] bg-blue-50 text-blue-800 border border-blue-200/80 px-1.5 py-0.2 rounded font-bold" title={`Phụ cấp bảo vệ (${p.securityHours}h)`}>
                                🛡️ +{p.totalSecurityAllowance?.toLocaleString("vi-VN")}đ
                              </span>
                            )}
                            {p.nightHours > 0 && (
                              <span className="text-[9px] bg-purple-50 text-purple-800 border border-purple-200/80 px-1.5 py-0.2 rounded font-bold" title={`Phụ cấp ca khuya (${p.nightHours}h)`}>
                                🌙 +{p.totalNightAllowance?.toLocaleString("vi-VN")}đ
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-4 text-right  text-emerald-600">
                        <div className="flex items-center justify-end gap-1.5">
                          <span>+{p.totalBonus?.toLocaleString("vi-VN")}đ</span>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPenaltyEmployee(p);
                              setShowPenaltyModal(true);
                            }}
                            className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase transition-all cursor-pointer"
                          >
                            Xem
                          </button>
                        </div>
                      </td>
                      <td className="p-4 text-right  text-red-600">
                        <div className="flex items-center justify-end gap-1.5">
                          <span>-{p.totalPenalty?.toLocaleString("vi-VN")}đ</span>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPenaltyEmployee(p);
                              setShowPenaltyModal(true);
                            }}
                            className="px-1.5 py-0.5 rounded bg-red-50 hover:bg-red-100 text-[#7A2F1E] text-[9px] font-black uppercase transition-all cursor-pointer"
                          >
                            Xem
                          </button>
                        </div>
                      </td>
                      <td className="p-4 text-right  text-amber-700">
                        <div className="flex items-center justify-end gap-1.5">
                          <span>-{p.totalAdvance?.toLocaleString("vi-VN") || 0}đ</span>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPenaltyEmployee(p);
                              setShowPenaltyModal(true);
                            }}
                            className="px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 text-[9px] font-black uppercase transition-all cursor-pointer"
                          >
                            Xem
                          </button>
                        </div>
                      </td>
                      <td className="p-4 text-right  font-black text-sm text-[#7c4831] bg-[#7c4831]/5">{p.finalAmount?.toLocaleString("vi-VN")}đ</td>
                      <td className="p-4 text-center">
                        <button
                          type="button"
                          disabled={isSavingPayout}
                          onClick={() => handleToggleMonthlyPayout(p, p.finalAmount || 0)}
                          className={`inline-flex flex-col items-center justify-center px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase border transition-all cursor-pointer disabled:opacity-50 min-w-[88px] ${
                            isPaid
                              ? "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700 shadow-xs"
                              : "bg-white text-amber-800 border-amber-300 hover:bg-amber-50"
                          }`}
                          title={isPaid ? `Đã lĩnh ngày ${formatShortPaidDate(payoutInfo?.paidAt)} (${payoutInfo?.paidBy || "Admin"}). Bấm để hủy.` : "Bấm để đánh dấu đã lĩnh lương tháng này"}
                        >
                          {isSavingPayout ? (
                            <span className="flex items-center gap-1"><RefreshCw size={10} className="animate-spin" /> Lưu...</span>
                          ) : isPaid ? (
                            <>
                              <span className="flex items-center gap-1"><Check size={11} /> Đã lĩnh</span>
                              {payoutInfo?.paidAt && <span className="text-[8.5px] font-semibold opacity-90">{formatShortPaidDate(payoutInfo.paidAt)}</span>}
                            </>
                          ) : (
                            <span>Chưa lĩnh</span>
                          )}
                        </button>
                      </td>
                    </tr>
                  );})
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Detailed Attendance Logs Table */}
        <div className="card p-0 overflow-hidden border border-gray-150 shadow-sm bg-white mt-6">
          <div className="p-2 border-b border-gray-150 mb-1 flex justify-between items-center">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#7c4831]">Lịch sử chấm công</span>
            <span className="text-[10px] font-semibold text-gray-500"></span>
          </div>

          <div className="overflow-x-auto w-full pb-4" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-x pan-y" }}>
            <table className="w-full min-w-max text-left text-xs border-collapse whitespace-nowrap">
              <thead>
                <tr className="bg-gray-50 text-[#7c4831] uppercase text-[9px] font-black tracking-wider border-b border-gray-150">
                  <th className="px-6 py-4">Tên</th>
                  <th className="px-6 py-4">Ngày</th>
                  <th className="px-6 py-4">Ca</th>
                  <th className="px-6 py-4 text-center">Giờ vào</th>
                  <th className="px-6 py-4 text-center">Giờ ra</th>
                  <th className="px-6 py-4 text-center">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 font-semibold text-[#4B3621]">
                {(() => {
                  const list = officialSchedulesList.filter((s: any) => s.date >= payrollFromDate && s.date <= payrollToDate);
                  if (list.length === 0) {
                    return (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-gray-400 italic">Không có dữ liệu ca trực & chấm công trong khoảng thời gian này.</td>
                      </tr>
                    );
                  }
                  return list.map((s: any) => {
                    let lateInfo = "";
                    let earlyInfo = "";

                    if (s.checkInTime) {
                      // Parse times
                      const startParts = s.startTime.split(":");
                      const realParts = s.checkInTime.split(":");
                      const startMin = parseInt(startParts[0]) * 60 + parseInt(startParts[1]);
                      const realMin = parseInt(realParts[0]) * 60 + parseInt(realParts[1]);
                      if (realMin > startMin) {
                        lateInfo = `(Trễ ${realMin - startMin} phút)`;
                      } else if (startMin - realMin > 720) {
                        const diff = (realMin + 1440) - startMin;
                        if (diff > 0) {
                          lateInfo = `(Trễ ${diff} phút)`;
                        }
                      }
                    }

                    if (s.checkOutTime) {
                      const endParts = s.endTime.split(":");
                      const realParts = s.checkOutTime.split(":");
                      const endMin = parseInt(endParts[0]) * 60 + parseInt(endParts[1]);
                      const realMin = parseInt(realParts[0]) * 60 + parseInt(realParts[1]);
                      if (realMin < endMin) {
                        earlyInfo = `(Về sớm ${endMin - realMin} phút)`;
                      } else if (realMin - endMin > 720) {
                        const diff = (endMin + 1440) - realMin;
                        if (diff > 0) {
                          earlyInfo = `(Về sớm ${diff} phút)`;
                        }
                      }
                    }

                    return (
                      <tr key={s.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="p-4 uppercase tracking-tight font-black">{s.staffName}</td>
                        <td className="p-4 font-mono">{s.date}</td>
                        <td className="p-4 font-mono text-gray-600">{s.startTime} - {s.endTime}</td>
                        <td className="p-4 text-center font-mono font-black">
                          <span className="text-emerald-700">{s.checkInTime || "--:--"}</span>{" "}
                          {lateInfo && <span className="text-red-600 text-[10px] block font-bold">{lateInfo}</span>}
                        </td>
                        <td className="p-4 text-center font-mono font-black">
                          <span className="text-amber-700">{s.checkOutTime || "--:--"}</span>{" "}
                          {earlyInfo && <span className="text-[#92400E] text-[10px] block font-bold">{earlyInfo}</span>}
                        </td>
                        <td className="p-4 text-center">
                          {s.clockedOut ? (
                            <span className="pill pill-green border border-emerald-200">Hoàn thành</span>
                          ) : s.clockedIn ? (
                            <span className="pill pill-amber border border-amber-200">Đang làm việc</span>
                          ) : (
                            <span className="pill pill-red border border-red-200">Vắng / Chưa checkin</span>
                          )}
                        </td>
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  // === REQUESTS ===
  const ReqsView = () => {
    const adminPending = requests?.filter((r: any) => r.type === "leave" && r.status === "pending") || [];
    const peerPending = requests?.filter((r: any) => (r.type === "swap" || r.type === "extension") && r.status === "pending") || [];
    const resolved = requests?.filter((r: any) => r.status !== "pending") || [];
    return (
      <div className="space-y-6 anim-fadeUp text-[#4B3621]">
        <div className="border-b border-gray-200/50 pb-4">
          <h2 className="text-2xl font-black uppercase tracking-tight text-[#7c4831]">Phê Duyệt Đơn Nhân Sự</h2>
          <p className="text-xs font-bold text-[#7c4831]/60 uppercase mt-0.5">Duyệt xin nghỉ phép của nhân viên & Theo dõi đơn tự đổi ca / kéo ca của nhân sự</p>
        </div>

        {/* 1. Đơn Nghỉ Phép Chờ Quản Lý Duyệt */}
        <div className="card space-y-4">
          <h3 className="text-sm font-extrabold uppercase tracking-wider flex items-center gap-2 text-[#92400E] border-b border-gray-100 pb-3">
            <FileCheck size={16} /> Đơn Nghỉ Phép Chờ Quản Lý Duyệt ({adminPending.length})
          </h3>
          {adminPending.length === 0 ? (
            <p className="text-xs text-gray-400 italic py-6 text-center">Hiện tại không có đơn xin nghỉ phép nào đang chờ duyệt.</p>
          ) : adminPending.map((r: any) => (
            <div key={r.id} className="p-4 rounded-2xl bg-[#FAF9F6] border border-gray-100 space-y-3.5 shadow-xs anim-scaleIn">
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2.5">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center font-extrabold text-[10px] shadow-xs border ${getAvatarBg(r.staffName)}`}>
                    {getInitials(r.staffName)}
                  </div>
                  <span className="font-extrabold text-sm uppercase tracking-tight text-[#4B3621]">{r.staffName}</span>
                </div>
                <span className="pill pill-violet border">Nghỉ phép</span>
              </div>
              <div className="text-xs text-[#4B3621] font-semibold bg-white p-3 rounded-xl border border-gray-100 leading-relaxed space-y-1">
                <p>{r.date} — {r.details}</p>
              </div>
              <div className="flex gap-2.5 pt-1">
                <button onClick={async () => {
                  await approveRequest(r.id);
                  fetchOfficialSchedules();
                }} className="btn btn-success py-2 px-4 text-[10px] font-bold shadow-xs">
                  Duyệt Đơn
                </button>
                <button onClick={() => { rejectRequest(r.id); }} className="btn btn-danger py-2 px-4 text-[10px] font-bold shadow-xs">
                  Từ Chối
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* 2. Đơn nhân sự tự duyệt với nhau (Kéo ca & Đổi ca) - Admin chỉ theo dõi, không cần duyệt */}
        <div className="card space-y-4">
          <div className="border-b border-gray-100 pb-3">
            <h3 className="text-sm font-extrabold uppercase tracking-wider flex items-center gap-2 text-[#7c4831]">
              <Users size={16} /> Đơn Kéo Ca & Đổi Ca — Nhân Sự Tự Duyệt Với Nhau ({peerPending.length})
            </h3>
            <p className="text-[11px] text-gray-500 font-medium mt-0.5">
              Các đơn này do nhân viên gửi trực tiếp cho đồng nghiệp và tự duyệt với nhau trên ứng dụng nhân viên. Quản lý không cần duyệt.
            </p>
          </div>
          {peerPending.length === 0 ? (
            <p className="text-xs text-gray-400 italic py-4 text-center">Không có đơn đổi ca hoặc kéo ca nào đang chờ đồng nghiệp phản hồi.</p>
          ) : peerPending.map((r: any) => (
            <div key={r.id} className="p-4 rounded-2xl bg-[#FAF9F6]/80 border border-gray-100 space-y-2.5 shadow-xs">
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2.5">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center font-extrabold text-[10px] shadow-xs border ${getAvatarBg(r.staffName)}`}>
                    {getInitials(r.staffName)}
                  </div>
                  <div>
                    <span className="font-extrabold text-sm uppercase tracking-tight text-[#4B3621]">{r.staffName}</span>
                    <span className="text-[10px] text-gray-400 block font-semibold">Người gửi đơn</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`pill ${r.type === "extension" ? "pill-amber" : "pill-blue"} border`}>
                    {r.type === "extension" ? "Kéo ca" : "Đổi ca"}
                  </span>
                  <span className="pill pill-amber text-[9px] border font-bold">
                    {r.type === "extension" 
                      ? `Đang chờ ${r.swapWithStaffName || "đồng nghiệp"} duyệt kéo ca` 
                      : `Đang chờ ${r.swapWithStaffName || "đồng nghiệp"} duyệt đổi ca`}
                  </span>
                </div>
              </div>
              <div className="text-xs text-[#4B3621] font-semibold bg-white p-3 rounded-xl border border-gray-100 leading-relaxed space-y-1">
                <p>{r.date} — {r.details}</p>
                {r.swapWithStaffName && (
                  <p className="text-[10px] text-gray-500">
                    Gửi tới đồng nghiệp: <strong className="text-[#7c4831]">{r.swapWithStaffName}</strong>
                  </p>
                )}
              </div>
              <div className="text-[10px] text-amber-700 bg-amber-50/80 px-3 py-1.5 rounded-lg border border-amber-200/50 font-semibold">
                ℹ️ Nhân viên {r.swapWithStaffName || "được chọn"} sẽ nhận thông báo và tự duyệt đơn này trong ca của mình.
              </div>
            </div>
          ))}
        </div>

        <div className="card space-y-4">
          <h3 className="text-xs font-extrabold uppercase text-gray-400 border-b border-gray-100 pb-2.5">Đơn Đã Xử Lý ({resolved.length})</h3>
          <div className="space-y-3">
            {resolved.map((r: any) => (
              <div key={r.id} className="p-3.5 rounded-2xl bg-[#FAF9F6]/60 border border-gray-100 text-xs flex justify-between items-center opacity-85 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center font-extrabold text-[9px] border ${getAvatarBg(r.staffName)}`}>
                    {getInitials(r.staffName)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-extrabold uppercase text-[#4B3621] tracking-tight">{r.staffName}</p>
                      <span className={`pill ${r.type === "leave" ? "pill-violet" : r.type === "extension" ? "pill-amber" : "pill-blue"} text-[8px]`}>
                        {r.type === "leave" ? "Nghỉ phép" : r.type === "extension" ? "Kéo ca" : "Đổi ca"}
                      </span>
                    </div>
                    <p className="text-[#7c4831]/70 font-semibold mt-0.5">{r.date} — {r.details}</p>
                    {r.swapWithStaffName && (
                      <p className="text-[10px] text-gray-500">{r.type === "extension" ? "Người kéo ca: " : "Đổi với: "}<strong className="text-[#7c4831]">{r.swapWithStaffName}</strong></p>
                    )}
                  </div>
                </div>
                <span className={`pill ${r.status === "approved" ? "pill-green" : "pill-red"} text-[8px] font-bold border`}>{r.status === "approved" ? "Đã Duyệt" : "Bác Bỏ"}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  // === LOYALTY ===
  const LoyaltyView = () => (
    <div className="space-y-6 anim-fadeUp text-[#4B3621]">
      <div className="border-b border-gray-200/50 pb-4">
        <h2 className="text-2xl font-black uppercase tracking-tight text-[#7c4831]">Điểm Loyalty & Thực Đơn</h2>
        <p className="text-xs font-bold text-[#7c4831]/60 uppercase mt-0.5">Điều chỉnh điểm thành viên thủ công & Cập nhật Menu chi nhánh</p>
      </div>

      {/* Edit Points */}
      <div className="card space-y-4">
        <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
          <Edit3 size={16} className="text-[#7c4831]" /> Sửa điểm khách hàng thủ công
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <input type="tel" placeholder="Số điện thoại khách *" value={editPhone} onChange={e => setEditPhone(e.target.value)} className="input text-sm font-semibold" id="edit-phone" />
          <input type="number" placeholder="Số điểm mới *" value={editPts} onChange={e => setEditPts(e.target.value)} className="input text-sm font-semibold" id="edit-pts" />
          <button onClick={() => { if (!editPhone || !editPts) return; adjustPointsManually(editPhone.trim(), parseInt(editPts)); alert("Cập nhật số điểm thành công!"); setEditPhone(""); setEditPts(""); }}
            className="btn btn-primary py-2.5 text-xs" id="edit-pts-btn">Cập Nhật Ngay</button>
        </div>
      </div>

      {/* Customer List */}
      <div className="card space-y-4">
        <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
          <Users size={16} className="text-[#7c4831]" /> Danh Sách Khách Hàng Đăng Ký ({customers?.length || 0})
        </h3>
        <div className="space-y-3">
          {(customers || []).map((c: any) => (
            <div key={c.phone} className="p-3.5 rounded-2xl bg-[#FAF9F6] border border-gray-100 text-sm flex justify-between items-center shadow-xs transition-all hover:bg-white">
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-full flex items-center justify-center font-extrabold text-[10px] shadow-xs border ${getAvatarBg(c.name)}`}>
                  {getInitials(c.name)}
                </div>
                <div>
                  <p className="font-extrabold text-sm text-[#4B3621] uppercase tracking-tight">{c.name}</p>
                  <p className="text-[10px] font-bold text-gray-400 mt-0.5">{c.phone} • {c.email}</p>
                </div>
              </div>
              <span className="pill bg-[#E0F2FE] text-[#075985]  font-extrabold border border-sky-100">{c.points}đ</span>
            </div>
          ))}
        </div>
      </div>

      {/* Menu Upload */}
      <div className="card space-y-4">
        <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
          <ImagePlus size={16} className="text-[#7c4831]" /> Cấu Hình Hình Ảnh Thực Đơn
        </h3>

        {/* Responsive grid for multi menu images */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 max-w-2xl">
          {menuImages && menuImages.map((img: any) => (
            <div key={img.id} className="relative group border border-gray-100 rounded-2xl overflow-hidden shadow-xs bg-gray-50 flex flex-col">
              <div className="relative aspect-square w-full overflow-hidden bg-white">
                <img src={img.url} alt="Menu thumbnail" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    if (confirm("Bạn có chắc chắn muốn xóa hình ảnh thực đơn này?")) {
                      const updated = menuImages.filter((item: any) => item.id !== img.id);
                      updateMenuImages(updated);
                    }
                  }}
                  className="absolute top-2 right-2 p-1.5 bg-red-500 hover:bg-red-600 text-white rounded-lg opacity-90 transition-all hover:scale-105"
                  title="Xóa ảnh"
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <div className="p-2.5 flex items-center gap-2 border-t border-gray-100 bg-white">
                <input
                  type="checkbox"
                  checked={img.active}
                  onChange={(e) => {
                    const updated = menuImages.map((item: any) =>
                      item.id === img.id ? { ...item, active: e.target.checked } : item
                    );
                    updateMenuImages(updated);
                  }}
                  className="w-4 h-4 rounded-sm border-gray-300 text-[#7c4831] focus:ring-[#7c4831]"
                  id={`check-${img.id}`}
                />
                <label htmlFor={`check-${img.id}`} className="text-xs font-bold text-gray-700 cursor-pointer select-none">
                  Hoạt động
                </label>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-2 pt-2 max-w-lg">
          <label className="text-xs font-bold text-gray-500 uppercase">Tải các tệp hình ảnh thực đơn lên trực tiếp (Chọn nhiều ảnh):</label>
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={e => {
              const files = e.target.files;
              if (files && files.length > 0) {
                const promises = Array.from(files).map(file => {
                  return new Promise<string>((resolve) => {
                    const reader = new FileReader();
                    reader.onloadend = () => {
                      if (typeof reader.result === "string") {
                        resolve(reader.result);
                      }
                    };
                    reader.readAsDataURL(file);
                  });
                });
                Promise.all(promises).then(urls => {
                  const newItems = urls.map((url, idx) => ({
                    id: `menu-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 4)}`,
                    url,
                    active: true
                  }));
                  updateMenuImages([...(menuImages || []), ...newItems]);
                  alert("Tải lên các hình ảnh thực đơn thành công!");
                });
              }
            }}
            className="input w-full text-xs font-semibold cursor-pointer"
            id="menu-file"
          />
        </div>
      </div>
    </div>
  );

  // === FEEDBACK ===
  const FeedbackView = () => {
    const uniquePhones = Array.from(new Set((feedbacks || []).map((f: any) => f.customerPhone))) as string[];

    // Pick the first phone number if none is selected yet
    const currentPhone = selectedFeedbackPhone || uniquePhones[0] || null;
    const currentMessages = feedbacks?.filter((f: any) => f.customerPhone === currentPhone) || [];
    const currentCustomerName = currentMessages[0]?.customerName || currentPhone || "";

    return (
      <div className="space-y-6 anim-fadeUp text-[#4B3621] h-[calc(100vh-160px)] flex flex-col">
        <div className="border-b border-gray-200/50 pb-4 shrink-0">
          <h2 className="text-2xl font-black uppercase tracking-tight text-[#7c4831]">Ý Kiến Góp Ý Khách Hàng</h2>
          <p className="text-xs font-bold text-[#7c4831]/60 uppercase mt-0.5">Phản hồi trực tiếp các ý kiến đóng góp từ thực khách</p>
        </div>

        {uniquePhones.length === 0 ? (
          <div className="card text-center py-10 flex-grow flex items-center justify-center"><p className="text-xs text-[#4B3621]/60 font-bold italic">Chưa nhận được phản hồi góp ý nào.</p></div>
        ) : (
          <div className="flex flex-col lg:flex-row flex-grow border border-gray-150 rounded-2xl overflow-hidden bg-white shadow-sm h-0">
            {/* Split Left: Customer List */}
            <div className="w-full lg:w-80 border-r border-gray-150 flex flex-col h-1/3 lg:h-full bg-[#FAF9F6]">
              <div className="p-3 border-b border-gray-150 bg-white font-bold text-xs uppercase tracking-wider text-[#7c4831]">Danh sách hội thoại</div>
              <div className="overflow-y-auto flex-grow divide-y divide-gray-100">
                {uniquePhones.map(phone => {
                  const userMessages = feedbacks.filter((f: any) => f.customerPhone === phone);
                  const lastMessage = userMessages[userMessages.length - 1];
                  const name = lastMessage?.customerName || phone;
                  const isSelected = currentPhone === phone;

                  return (
                    <button
                      key={phone}
                      onClick={() => setSelectedFeedbackPhone(phone)}
                      className={`w-full text-left p-3.5 transition-all flex items-center gap-3 hover:bg-[#7c4831]/5 ${isSelected ? "bg-[#7c4831]/10 border-l-4 border-l-[#7c4831]" : ""}`}
                    >
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center font-extrabold text-[10px] border shrink-0 ${getAvatarBg(name)}`}>
                        {getInitials(name)}
                      </div>
                      <div className="flex-grow min-w-0">
                        <div className="flex justify-between items-baseline mb-0.5">
                          <p className="font-extrabold text-xs text-[#4B3621] uppercase truncate">{name}</p>
                        </div>
                        <p className="text-[10px] text-gray-500 font-bold ">{phone}</p>
                        {lastMessage && (
                          <p className="text-[10.5px] text-gray-600 truncate mt-0.5 font-medium">{lastMessage.message}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Split Right: Conversational Chat Pane */}
            <div className="flex-grow flex flex-col h-2/3 lg:h-full bg-white">
              {currentPhone ? (
                <>
                  {/* Chat Pane Header */}
                  <div className="p-3.5 border-b border-gray-150 flex items-center justify-between bg-white shrink-0">
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center font-extrabold text-[10px] border ${getAvatarBg(currentCustomerName)}`}>
                        {getInitials(currentCustomerName)}
                      </div>
                      <div>
                        <h4 className="font-extrabold uppercase text-xs text-[#4B3621] tracking-tight">{currentCustomerName}</h4>
                        <span className="text-[9px] font-bold text-gray-400  mt-0.5 block">{currentPhone}</span>
                      </div>
                    </div>
                  </div>

                  {/* Message Bubble Feed */}
                  <div className="flex-grow overflow-y-auto p-4 space-y-4 bg-[#FAF9F6]">
                    {currentMessages.map((m: any) => {
                      const isAdmin = m.sender === "admin";
                      return (
                        <div key={m.id} className={`flex flex-col max-w-[75%] ${isAdmin ? "ml-auto items-end" : "mr-auto items-start"}`}>
                          <div className={`p-3 rounded-2xl text-xs font-semibold leading-relaxed ${isAdmin ? "bg-[#7c4831] text-white rounded-tr-none shadow-sm" : "bg-white text-[#4B3621] rounded-tl-none border border-gray-200/80 shadow-sm"}`}>
                            <p>{m.message}</p>
                          </div>
                          <span className="text-[8px] font-bold text-[#7c4831]/60 mt-1 uppercase tracking-wider">
                            {isAdmin ? "Bạn" : "Khách hàng"} • {m.timestamp}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Message Input Panel */}
                  <div className="p-3.5 border-t border-gray-150 bg-white shrink-0">
                    <div className="flex gap-2.5">
                      <input
                        type="text"
                        placeholder={`Trả lời cho ${currentCustomerName}...`}
                        className="input flex-grow text-xs font-semibold"
                        onKeyDown={e => {
                          if (e.key === "Enter" && (e.target as any).value) {
                            sendFeedbackReply(currentPhone, (e.target as any).value);
                            (e.target as any).value = "";
                          }
                        }}
                        id={`reply-${currentPhone}`}
                      />
                      <button
                        onClick={() => {
                          const el = document.getElementById(`reply-${currentPhone}`) as HTMLInputElement;
                          if (el?.value) {
                            sendFeedbackReply(currentPhone, el.value);
                            el.value = "";
                          }
                        }}
                        className="btn btn-primary px-5 text-xs shrink-0"
                      >
                        <Send size={13} />
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex-grow flex items-center justify-center text-gray-400 font-bold italic text-xs">Vui lòng chọn một cuộc trò chuyện để bắt đầu</div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  // === ADJUSTMENTS ===
  const AdjustmentsView = () => {
    const getLatePenaltyAmount = (lateMin: number) => {
      const startMins = parseInt(latePenaltyStartMinutes) || 10;
      const baseAmt = parseFloat(latePenaltyBaseAmount) || 50000;
      const intervalMins = parseInt(latePenaltyIntervalMinutes) || 10;
      const multiplier = parseFloat(latePenaltyMultiplier) || 2;
      const maxAmt = parseFloat(latePenaltyMaxAmount) || 500000;

      if (lateMin < startMins) return 0;
      const intervals = Math.floor((lateMin - startMins) / intervalMins);
      const multiplierFactor = Math.pow(multiplier, intervals);
      return Math.min(baseAmt * multiplierFactor, maxAmt);
    };

    // Group adjustments by employee id/name
    const groupedAdjustments: { [key: string]: { employeeKey: string; employeeName: string; adjustments: any[]; totalBonus: number; totalPenalty: number; totalAdvance: number } } = {};
    adjustmentsList.forEach((a: any, realIndex: number) => {
      if (a.Date && (a.Date < payrollFromDate || a.Date > payrollToDate)) return;
      const key = a.EmployeeId || a.EmployeeName || "unknown";
      if (!groupedAdjustments[key]) {
        groupedAdjustments[key] = {
          employeeKey: key,
          employeeName: a.EmployeeName || "Nhân viên",
          adjustments: [],
          totalBonus: 0,
          totalPenalty: 0,
          totalAdvance: 0
        };
      }
      const amount = a.Amount || (a.Quantity * (a.AmountPerUnit || 0)) || 0;
      if (a.Type === "bonus") {
        groupedAdjustments[key].totalBonus += amount;
      } else if (a.Type === "advance") {
        groupedAdjustments[key].totalAdvance += amount;
      } else {
        groupedAdjustments[key].totalPenalty += amount;
      }
      groupedAdjustments[key].adjustments.push({
        ...a,
        Id: a.Id || a.id || `adj_${realIndex}`,
        originalIndex: realIndex
      });
    });

    // Thêm các ca đi trễ tự động vào bảng thưởng phạt
    (officialSchedulesList || [])
      .filter((s: any) => s.checkInTime && s.date >= payrollFromDate && s.date <= payrollToDate)
      .forEach((s: any) => {
        const autoKey = `${s.userId}_${s.date}_${s.startTime}_penalty`;
        const hasOverride = adjustmentsList.some((a: any) => a.IsAutoOverride && a.OverrideKey === autoKey);
        if (hasOverride) return;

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
        if (amount > 0) {
          const key = s.userId || s.staffName || "unknown";
          if (!groupedAdjustments[key]) {
            groupedAdjustments[key] = {
              employeeKey: key,
              employeeName: s.staffName || "Nhân viên",
              adjustments: [],
              totalBonus: 0,
              totalPenalty: 0,
              totalAdvance: 0
            };
          }
          groupedAdjustments[key].totalPenalty += amount;
          groupedAdjustments[key].adjustments.push({
            EmployeeId: s.userId,
            EmployeeName: s.staffName,
            Type: "penalty",
            Amount: amount,
            Date: s.date,
            Note: `Đi muộn ${lateMin} phút (Ca ${s.startTime} - ${s.endTime})`,
            IsAuto: true,
            AutoKey: autoKey
          });
        }
        // Tăng do đi làm vào ngày lễ (Thưởng lễ hệ số & flat bonus)
        const matchedHoliday = detailedHolidaysList.find((h: any) => h.Date === s.date);
        if (matchedHoliday && s.clockedOut) {
          const autoKey = `${s.userId}_${s.date}_${s.startTime}_bonus`;
          const hasOverride = adjustmentsList.some((a: any) => a.IsAutoOverride && a.OverrideKey === autoKey);
          if (hasOverride) return;

          const mult = matchedHoliday.Multiplier > 0 ? matchedHoliday.Multiplier : 2.0;
          const flat = matchedHoliday.FlatBonus || 0;
          if (mult > 1.0 || flat > 0) {
            const staff = staffList.find((emp: any) => emp.id === s.userId);
            const hourlyWage = getStaffHourlyWageForDateClient(s.userId, s.date, staff ? staff.hourlyWage : 25000);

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
              const key = s.userId || s.staffName || "unknown";
              if (!groupedAdjustments[key]) {
                groupedAdjustments[key] = {
                  employeeKey: key,
                  employeeName: s.staffName || "Nhân viên",
                  adjustments: [],
                  totalBonus: 0,
                  totalPenalty: 0,
                  totalAdvance: 0
                };
              }
              groupedAdjustments[key].totalBonus += totalHolidayBonus;
              groupedAdjustments[key].adjustments.push({
                EmployeeId: s.userId,
                EmployeeName: s.staffName,
                Type: "bonus",
                Amount: totalHolidayBonus,
                Date: s.date,
                Note: `Đi làm ngày lễ ${matchedHoliday.Note} (Hệ số x${mult}${flat > 0 ? ` + ${flat.toLocaleString()}đ` : ''})`,
                IsAuto: true,
                AutoKey: autoKey
              });
            }
          }
        }
      });

    return (
      <div className="space-y-6 anim-fadeUp text-[#4B3621]">
        <div className="border-b border-gray-200/50 pb-4">
          <h2 className="text-2xl font-black uppercase tracking-tight text-[#7c4831]">Tính Lương & Thưởng Phạt</h2>
          <p className="text-xs font-bold text-[#7c4831]/60 uppercase mt-0.5">Tính toán tự động tiền lương, quản lý thưởng nóng, phạt hành chính và cấu hình hệ thống lương</p>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-gray-150 pb-3 mb-4">
          <button
            onClick={() => setAdjActiveTab("payroll")}
            type="button"
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all ${adjActiveTab === "payroll"
              ? "bg-[#7c4831] text-white shadow-xs"
              : "bg-[#FAF9F6] text-[#4B3621] hover:bg-[#7c4831]/5 border border-gray-200/50"
              }`}
          >
            Bảng Lương
          </button>
          <button
            onClick={() => setAdjActiveTab("history")}
            type="button"
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all ${adjActiveTab === "history"
              ? "bg-[#7c4831] text-white shadow-xs"
              : "bg-[#FAF9F6] text-[#4B3621] hover:bg-[#7c4831]/5 border border-gray-200/50"
              }`}
          >
            Lịch sử Thưởng & Phạt
          </button>
          <button
            onClick={() => setAdjActiveTab("rules")}
            type="button"
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all ${adjActiveTab === "rules"
              ? "bg-[#7c4831] text-white shadow-xs"
              : "bg-[#FAF9F6] text-[#4B3621] hover:bg-[#7c4831]/5 border border-gray-200/50"
              }`}
          >
            Cấu hình Phạt đi trễ
          </button>
          <button
            onClick={() => setAdjActiveTab("holidays")}
            type="button"
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all ${adjActiveTab === "holidays"
              ? "bg-[#7c4831] text-white shadow-xs"
              : "bg-[#FAF9F6] text-[#4B3621] hover:bg-[#7c4831]/5 border border-gray-200/50"
              }`}
          >
            Ngày nghỉ lễ chi tiết
          </button>
          <button
            onClick={() => setAdjActiveTab("wage_periods")}
            type="button"
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all ${adjActiveTab === "wage_periods"
              ? "bg-[#7c4831] text-white shadow-xs"
              : "bg-[#FAF9F6] text-[#4B3621] hover:bg-[#7c4831]/5 border border-gray-200/50"
              }`}
          >
            Lịch sử mức lương
          </button>
        </div>

        {/* Tab 0: Payroll calculator */}
        {adjActiveTab === "payroll" && (() => {
          const filteredPayrollList = payrollList.filter((p: any) => {
            if (!payrollStaffSearch.trim()) return true;
            const query = payrollStaffSearch.trim().toLowerCase();
            const cleanQuery = query.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
            const name = (p.fullName || "").toLowerCase();
            const cleanName = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
            const phone = (p.phoneNumber || "").toLowerCase();
            return cleanName.includes(cleanQuery) || name.includes(query) || phone.includes(query);
          });

          const sumHours = Math.round(filteredPayrollList.reduce((acc: number, p: any) => acc + (p.totalWorkedHours || 0), 0) * 10) / 10;
          const sumBaseSalary = filteredPayrollList.reduce((acc: number, p: any) => acc + (p.baseSalary || 0), 0);
          const sumAllowance = filteredPayrollList.reduce((acc: number, p: any) => acc + (p.totalShiftAllowance || 0), 0);
          const sumBonus = filteredPayrollList.reduce((acc: number, p: any) => {
            const g = groupedAdjustments[p.userId] || groupedAdjustments[p.fullName] || {};
            return acc + (g.totalBonus || p.totalBonus || 0);
          }, 0);
          const sumPenalty = filteredPayrollList.reduce((acc: number, p: any) => {
            const g = groupedAdjustments[p.userId] || groupedAdjustments[p.fullName] || {};
            return acc + (g.totalPenalty || p.totalPenalty || 0);
          }, 0);
          const sumAdvance = filteredPayrollList.reduce((acc: number, p: any) => {
            const g = groupedAdjustments[p.userId] || groupedAdjustments[p.fullName] || {};
            return acc + (g.totalAdvance || p.totalAdvance || 0);
          }, 0);
          const sumFinal = sumBaseSalary + sumAllowance + sumBonus - sumPenalty - sumAdvance;

          return (
            <div className="space-y-6">
              {exportSuccessMsg && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-2xl flex items-center justify-between shadow-xs anim-fadeUp">
                  <span className="font-bold flex items-center gap-2">
                    <CheckCircle size={15} className="text-emerald-600 shrink-0" />
                    {exportSuccessMsg}
                  </span>
                  <button type="button" onClick={() => setExportSuccessMsg(null)} className="text-emerald-700 hover:text-emerald-900 text-xs font-black cursor-pointer">✕</button>
                </div>
              )}

              {/* Date Selector Form */}
              <div className="card space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7c4831]">
                    Chọn thời gian & Lọc nhân viên
                  </h3>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {recentPayrollMonths.slice(0, 2).map((m, idx) => (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() => handleSelectPayrollMonth(m.value)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase border transition-all cursor-pointer ${
                          payrollSelectedMonth === m.value
                            ? "bg-[#7c4831] text-white border-[#7c4831]"
                            : "bg-[#FAF9F6] text-[#7c4831] border-gray-200 hover:bg-[#F4EADF]"
                        }`}
                      >
                        {idx === 0 ? "Tháng này" : "Tháng trước"}
                      </button>
                    ))}
                    {payrollStaffSearch && (
                      <button
                        type="button"
                        onClick={() => setPayrollStaffSearch("")}
                        className="text-[10px] text-rose-600 hover:underline font-bold cursor-pointer ml-1"
                      >
                        ✕ Bỏ lọc nhân viên
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 items-end">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Chọn nhanh tháng:</label>
                    <select
                      value={payrollSelectedMonth}
                      onChange={e => handleSelectPayrollMonth(e.target.value)}
                      className="input text-xs font-bold w-48 bg-[#FAF9F6] cursor-pointer"
                    >
                      <option value="">-- Tùy chỉnh ngày --</option>
                      {recentPayrollMonths.map(m => (
                        <option key={m.value} value={m.value}>{m.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Từ ngày:</label>
                    <input
                      type="date"
                      value={payrollFromDate}
                      onChange={e => { setPayrollSelectedMonth(""); setPayrollFromDate(e.target.value); }}
                      className="input text-xs font-semibold w-36"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Đến ngày:</label>
                    <input
                      type="date"
                      value={payrollToDate}
                      onChange={e => { setPayrollSelectedMonth(""); setPayrollToDate(e.target.value); }}
                      className="input text-xs font-semibold w-36"
                    />
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      onClick={() => fetchPayrollData()}
                      disabled={payrollLoading}
                      type="button"
                      className="btn btn-primary text-xs py-2 px-3.5 h-9 flex items-center gap-1.5 shadow-xs"
                    >
                      {payrollLoading ? <RefreshCw size={13} className="animate-spin" /> : "Tính Lương"}
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPayrollExcel}
                      disabled={isExportingPayrollExcel || payrollList.length === 0}
                      className="btn text-xs py-2 px-3 h-9 flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl shadow-xs disabled:opacity-50 cursor-pointer"
                      title="Xuất toàn bộ bảng lương ra file Excel (.xlsx)"
                    >
                      {isExportingPayrollExcel ? <RefreshCw size={13} className="animate-spin" /> : <FileSpreadsheet size={13} />}
                      <span className="hidden sm:inline">Xuất Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportPayrollImage("copy")}
                      disabled={isExportingPayrollImage || payrollList.length === 0}
                      className="btn text-xs py-2 px-3 h-9 flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-xs disabled:opacity-50 cursor-pointer"
                      title="Sao chép ảnh bảng lương vào bộ nhớ tạm để dán vào Zalo"
                    >
                      {isExportingPayrollImage ? <RefreshCw size={13} className="animate-spin" /> : <Copy size={13} />}
                      <span className="hidden sm:inline">Copy Zalo</span>
                    </button>
                  </div>

                  {/* Box Search & Filter theo tên nhân viên */}
                  <div className="space-y-1 flex-1 min-w-[260px]">
                    <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">
                      Tìm kiếm / Lọc theo nhân viên:
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          placeholder="Gõ tên hoặc SĐT..."
                          value={payrollStaffSearch}
                          onChange={e => setPayrollStaffSearch(e.target.value)}
                          style={{ paddingLeft: "2.25rem", paddingRight: "2rem" }}
                          className="w-full py-1.5 h-9 text-xs font-semibold bg-white border border-gray-200 rounded-xl focus:outline-none focus:border-[#7c4831]"
                        />
                        {payrollStaffSearch && (
                          <button
                            type="button"
                            onClick={() => setPayrollStaffSearch("")}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs font-black cursor-pointer p-0.5"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                      <select
                        value={payrollStaffSearch}
                        onChange={e => setPayrollStaffSearch(e.target.value)}
                        className="input h-9 text-xs font-semibold bg-white border border-gray-200 rounded-xl max-w-[160px] sm:max-w-[200px]"
                      >
                        <option value="">-- Tất cả nhân viên --</option>
                        {Array.from(new Set(payrollList.map((p: any) => p.fullName).filter(Boolean))).map((name: any) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* Payroll Table */}
              <div ref={payrollCaptureRef} className="card p-0 overflow-hidden border border-gray-150 shadow-sm bg-white">
                {/* Header hiển thị khi xuất ảnh bảng lương */}
                <div className="p-4 bg-gradient-to-r from-[#7c4831] to-[#55301f] text-white flex flex-wrap justify-between items-center gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-black uppercase tracking-wider">The Moods Coffee & Tea</span>
                      <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-white/20 font-black uppercase tracking-wider">Bảng Lương Tháng</span>
                    </div>
                    <p className="text-xs text-white/85 font-semibold mt-1">
                      Chi nhánh: <span className="font-bold text-white">{activeLocation?.name || "Gò Vấp"}</span> • Kỳ tính lương: <span className="font-bold text-white">{payrollFromDate}</span> đến <span className="font-bold text-white">{payrollToDate}</span>
                    </p>
                  </div>
                  <div className="text-right text-[10px] text-white/80 font-medium">
                    <p className="uppercase tracking-wider font-bold text-white/90">Đơn vị: VNĐ</p>
                    <p className="mt-0.5">Tổng số: <span className="font-black text-white">{filteredPayrollList.length} nhân viên</span></p>
                  </div>
                </div>

                {/* Toolbar điều khiển (chỉ hiển thị trên web, tự động ẩn khi chụp ảnh) */}
                <div data-exclude-export="true" className="p-3 border-b border-gray-150 flex flex-col sm:flex-row sm:flex-wrap justify-between sm:items-center gap-2.5 bg-[#FAF9F6]/50">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#7c4831]">Bảng lương chi nhánh</span>
                    <span className="text-[10px] font-semibold text-gray-500">Đơn vị: VNĐ</span>
                    {filteredPayrollList.length > 0 && (() => {
                      const activeMk = getActivePayrollMonthKey();
                      const [yy, mm] = activeMk.split("-");
                      const mMap = monthlyPayrollPayouts[activeMk] || {};
                      const paidCount = filteredPayrollList.filter((emp: any) => !!mMap[emp.userId]?.paid).length;
                      return (
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold flex items-center gap-1 border ${
                          paidCount === filteredPayrollList.length
                            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                            : "bg-amber-50 border-amber-200 text-amber-800"
                        }`}>
                          <CheckCircle size={10} /> Đã lĩnh: {paidCount}/{filteredPayrollList.length} NV (T{mm}/{yy})
                        </span>
                      );
                    })()}
                    {payrollPayoutMsg && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-600 text-white font-bold flex items-center gap-1">
                        {payrollPayoutMsg}
                      </span>
                    )}
                    {payrollOrderSaving && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 font-bold flex items-center gap-1">
                        <RefreshCw size={10} className="animate-spin" /> Đang lưu thứ tự...
                      </span>
                    )}
                    {payrollOrderSavedMsg && !payrollOrderSaving && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold flex items-center gap-1">
                        <CheckCircle size={10} /> {payrollOrderSavedMsg}
                      </span>
                    )}
                    {payrollStaffSearch && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#7c4831]/10 text-[#7c4831] font-bold">
                        Đang lọc: "{payrollStaffSearch}" ({filteredPayrollList.length}/{payrollList.length} nhân viên)
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 sm:flex-wrap w-full sm:w-auto">
                    {/* Nút Sắp xếp thứ tự (tối ưu cho Mobile) */}
                    {payrollList.length > 1 && (
                      <button
                        type="button"
                        onClick={openPayrollReorderModal}
                        disabled={payrollOrderSaving}
                        className="px-3 py-2 sm:py-1.5 rounded-xl text-[11px] font-black uppercase flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs bg-amber-50 hover:bg-amber-100 text-[#7c4831] border border-[#7c4831]/25 disabled:opacity-50 active:scale-95"
                        title="Sắp xếp thứ tự nhân sự trên bảng lương và file Excel"
                      >
                        <ArrowUpDown size={13} />
                        <span>Sắp xếp</span>
                      </button>
                    )}

                    {/* Nút Xuất Excel */}
                    <button
                      type="button"
                      onClick={handleExportPayrollExcel}
                      disabled={isExportingPayrollExcel || payrollList.length === 0}
                      className="px-3 py-2 sm:py-1.5 rounded-xl text-[11px] font-black uppercase flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50 active:scale-95"
                      title="Xuất và tải toàn bộ bảng lương tháng này ra file Excel (.xlsx)"
                    >
                      {isExportingPayrollExcel ? (
                        <>
                          <RefreshCw size={12} className="animate-spin" />
                          <span>Đang xuất...</span>
                        </>
                      ) : (
                        <>
                          <FileSpreadsheet size={13} />
                          <span>Xuất Excel</span>
                        </>
                      )}
                    </button>

                    {/* Nút Tải Ảnh PNG */}
                    <button
                      type="button"
                      onClick={() => handleExportPayrollImage("download")}
                      disabled={isExportingPayrollImage || payrollList.length === 0}
                      className="px-3 py-2 sm:py-1.5 rounded-xl text-[11px] font-black uppercase flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs bg-[#7c4831] hover:bg-[#5e3524] text-white disabled:opacity-50 active:scale-95"
                      title="Chụp toàn bộ bảng lương và tải file ảnh (.png)"
                    >
                      {isExportingPayrollImage ? (
                        <>
                          <RefreshCw size={12} className="animate-spin" />
                          <span>Đang tạo ảnh...</span>
                        </>
                      ) : (
                        <>
                          <Camera size={13} />
                          <span>Tải Ảnh PNG</span>
                        </>
                      )}
                    </button>

                    {/* Nút Copy Ảnh gửi Zalo */}
                    <button
                      type="button"
                      onClick={() => handleExportPayrollImage("copy")}
                      disabled={isExportingPayrollImage || payrollList.length === 0}
                      className="px-3 py-2 sm:py-1.5 rounded-xl text-[11px] font-black uppercase flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 active:scale-95"
                      title="Sao chép ảnh bảng lương vào bộ nhớ tạm để dán (Ctrl+V) ngay vào nhóm Zalo"
                    >
                      <Copy size={12} />
                      <span>Copy gửi Zalo</span>
                    </button>

                    {payrollStaffSearch && (
                      <button
                        type="button"
                        onClick={() => setPayrollStaffSearch("")}
                        className="col-span-2 sm:col-span-1 text-[11px] text-[#7c4831] font-bold hover:underline flex items-center justify-center gap-1 cursor-pointer py-1 sm:ml-1"
                      >
                        <X size={12} /> Bỏ lọc ({filteredPayrollList.length})
                      </button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto w-full" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-x pan-y" }}>
                  <table className="w-full min-w-[800px] text-left text-xs border-collapse whitespace-nowrap">
                    <thead>
                      <tr className="bg-gray-50 text-[#7c4831] uppercase text-[9px] font-black tracking-wider border-b border-gray-150">
                        <th className="p-3 sm:p-4 sticky left-0 z-10 bg-gray-50 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] sm:shadow-none">Tên</th>
                        <th className="p-4">Số điện thoại</th>
                        <th className="p-4 text-right">Lương/giờ</th>
                        <th className="p-4 text-right">Giờ làm</th>
                        <th className="p-4 text-right">Lương cơ bản</th>
                        <th className="p-4 text-right text-blue-900">Phụ cấp ca</th>
                        <th className="p-4 text-right text-emerald-600">Thưởng</th>
                        <th className="p-4 text-right text-red-600">Phạt</th>
                        <th className="p-4 text-right text-amber-700">Tạm ứng</th>
                        <th className="p-4 text-right font-black text-[#7c4831]">Thực nhận</th>
                        <th className="p-4 text-center font-black text-[#7c4831]">Lĩnh lương (T{getActivePayrollMonthKey().split("-")[1]})</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 font-semibold text-[#4B3621]">
                      {payrollList.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="p-8 text-center text-gray-400 italic">Không có dữ liệu tính lương trong khoảng thời gian này. Bấm nút "Tính Lương" để tải dữ liệu.</td>
                        </tr>
                      ) : filteredPayrollList.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="p-8 text-center text-gray-400 italic">
                            Không tìm thấy nhân viên nào khớp với từ khóa "{payrollStaffSearch}".{" "}
                            <button
                              type="button"
                              onClick={() => setPayrollStaffSearch("")}
                              className="text-[#7c4831] font-bold underline ml-1 cursor-pointer"
                            >
                              Xóa bộ lọc
                            </button>
                          </td>
                        </tr>
                      ) : (
                        filteredPayrollList.map((p: any, idx: number) => {
                          const group = groupedAdjustments[p.userId] || groupedAdjustments[p.fullName] || {};
                          const totalBonus = group.totalBonus || p.totalBonus || 0;
                          const totalPenalty = group.totalPenalty || p.totalPenalty || 0;
                          const totalAdvance = group.totalAdvance || p.totalAdvance || 0;
                          const totalShiftAllowance = p.totalShiftAllowance || 0;
                          const finalAmount = (p.baseSalary || 0) + totalShiftAllowance + totalBonus - totalPenalty - totalAdvance;
                          const canReorder = !payrollStaffSearch.trim() && payrollList.length > 1;
                          const isDragged = draggedPayrollUserId === p.userId;
                          const isDragOver = dragOverPayrollUserId === p.userId && draggedPayrollUserId !== p.userId;
                          const activeMonthKey = getActivePayrollMonthKey();
                          const payoutInfo = monthlyPayrollPayouts[activeMonthKey]?.[p.userId];
                          const isPaid = !!payoutInfo?.paid;
                          const isSavingPayout = payrollPayoutSavingUserId === p.userId;
                          return (
                          <tr
                            key={p.userId}
                            draggable={canReorder}
                            onDragStart={e => {
                              if (!canReorder) return;
                              setDraggedPayrollUserId(p.userId);
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("text/plain", p.userId);
                            }}
                            onDragOver={e => {
                              if (!canReorder) return;
                              e.preventDefault();
                              e.dataTransfer.dropEffect = "move";
                              if (dragOverPayrollUserId !== p.userId) setDragOverPayrollUserId(p.userId);
                            }}
                            onDragLeave={() => {
                              if (dragOverPayrollUserId === p.userId) setDragOverPayrollUserId(null);
                            }}
                            onDrop={e => {
                              if (!canReorder) return;
                              e.preventDefault();
                              const sourceId = draggedPayrollUserId || e.dataTransfer.getData("text/plain");
                              handleDropPayrollStaff(sourceId, p.userId);
                            }}
                            onDragEnd={() => {
                              setDraggedPayrollUserId(null);
                              setDragOverPayrollUserId(null);
                            }}
                            className={`transition-colors ${isDragged ? "opacity-40 bg-amber-50/60" : isPaid ? "bg-emerald-50/25 hover:bg-emerald-50/45" : "hover:bg-gray-50/50"} ${isDragOver ? "border-t-2 border-t-[#7c4831] bg-[#7c4831]/5" : ""}`}
                          >
                            <td className={`p-3 sm:p-4 uppercase tracking-tight font-black sticky left-0 z-10 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] sm:shadow-none ${isPaid ? "bg-emerald-50/90" : "bg-white"}`}>
                              <div className="flex items-center gap-2">
                                {canReorder && (
                                  <div data-exclude-export="true" className="hidden sm:flex items-center gap-0.5 shrink-0">
                                    <span className="text-gray-400 hover:text-[#7c4831] cursor-grab active:cursor-grabbing p-0.5" title="Kéo thả để đổi vị trí">
                                      <GripVertical size={13} />
                                    </span>
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() => movePayrollStaff(idx, -1)}
                                      className="p-1 rounded hover:bg-[#7c4831]/10 text-[#7c4831] disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                                      title="Đưa lên trên"
                                    >
                                      <ArrowUp size={12} />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === filteredPayrollList.length - 1}
                                      onClick={() => movePayrollStaff(idx, 1)}
                                      className="p-1 rounded hover:bg-[#7c4831]/10 text-[#7c4831] disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                                      title="Đưa xuống dưới"
                                    >
                                      <ArrowDown size={12} />
                                    </button>
                                  </div>
                                )}
                                <span>{p.fullName}</span>
                              </div>
                            </td>
                            <td className="p-4 font-medium text-gray-500">{p.phoneNumber}</td>
                            <td className="p-4 text-right">{p.hourlyWage?.toLocaleString("vi-VN")}đ</td>
                            <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <span className="font-bold">{p.totalWorkedHours}h</span>
                          {p.details && p.details.length > 0 && (
                            <button
                              type="button"
                              data-exclude-export="true"
                              onClick={() => {
                                setSelectedShiftDetailsStaff(p);
                                setShowShiftDetailsModal(true);
                              }}
                              className="px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-800 text-[9px] font-black uppercase transition-all cursor-pointer"
                              title="Xem chi tiết từng ca làm"
                            >
                              Chi tiết
                            </button>
                          )}
                        </div>
                      </td>
                            <td className="p-4 text-right">{p.baseSalary?.toLocaleString("vi-VN")}đ</td>
                            <td className="p-4 text-right">
                              <div className="flex flex-col items-end gap-1">
                                <span className="font-extrabold text-blue-900">
                                  +{totalShiftAllowance.toLocaleString("vi-VN")}đ
                                </span>
                                <div className="flex items-center gap-1">
                                  {p.securityHours > 0 && (
                                    <span className="text-[9px] bg-blue-50 text-blue-800 border border-blue-200/80 px-1.5 py-0.2 rounded font-bold" title={`Phụ cấp bảo vệ (${p.securityHours}h)`}>
                                      🛡️ +{p.totalSecurityAllowance?.toLocaleString("vi-VN")}đ
                                    </span>
                                  )}
                                  {p.nightHours > 0 && (
                                    <span className="text-[9px] bg-purple-50 text-purple-800 border border-purple-200/80 px-1.5 py-0.2 rounded font-bold" title={`Phụ cấp ca khuya (${p.nightHours}h)`}>
                                      🌙 +{p.totalNightAllowance?.toLocaleString("vi-VN")}đ
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="p-4 text-right text-emerald-600">
                              <div className="flex items-center justify-end gap-1.5">
                                <span>+{totalBonus.toLocaleString("vi-VN")}đ</span>
                                <button
                                  type="button"
                                  data-exclude-export="true"
                                  onClick={() => {
                                    setSelectedPenaltyEmployee(p);
                                    setShowPenaltyModal(true);
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase transition-all cursor-pointer"
                                >
                                  Xem
                                </button>
                              </div>
                            </td>
                            <td className="p-4 text-right text-red-600">
                              <div className="flex items-center justify-end gap-1.5">
                                <span>-{totalPenalty.toLocaleString("vi-VN")}đ</span>
                                <button
                                  type="button"
                                  data-exclude-export="true"
                                  onClick={() => {
                                    setSelectedPenaltyEmployee(p);
                                    setShowPenaltyModal(true);
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-red-50 hover:bg-red-100 text-[#7A2F1E] text-[9px] font-black uppercase transition-all cursor-pointer"
                                >
                                  Xem
                                </button>
                              </div>
                            </td>
                            <td className="p-4 text-right text-amber-700">
                              <div className="flex items-center justify-end gap-1.5">
                                <span>-{totalAdvance.toLocaleString("vi-VN")}đ</span>
                                <button
                                  type="button"
                                  data-exclude-export="true"
                                  onClick={() => {
                                    setSelectedPenaltyEmployee(p);
                                    setShowPenaltyModal(true);
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 text-[9px] font-black uppercase transition-all cursor-pointer"
                                >
                                  Xem
                                </button>
                              </div>
                            </td>
                            <td className="p-4 text-right font-black text-sm text-[#7c4831] bg-[#7c4831]/5">{finalAmount.toLocaleString("vi-VN")}đ</td>
                            <td className="p-3 text-center">
                              <button
                                type="button"
                                disabled={isSavingPayout}
                                onClick={() => handleToggleMonthlyPayout(p, finalAmount)}
                                className={`inline-flex flex-col items-center justify-center px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase border transition-all cursor-pointer disabled:opacity-50 min-w-[88px] active:scale-95 ${
                                  isPaid
                                    ? "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700 shadow-xs"
                                    : "bg-white text-amber-800 border-amber-300 hover:bg-amber-50"
                                }`}
                                title={isPaid ? `Đã lĩnh ngày ${formatShortPaidDate(payoutInfo?.paidAt)} (${payoutInfo?.paidBy || "Admin"}). Bấm để hủy.` : "Bấm để đánh dấu đã lĩnh lương tháng này"}
                              >
                                {isSavingPayout ? (
                                  <span className="flex items-center gap-1"><RefreshCw size={10} className="animate-spin" /> Lưu...</span>
                                ) : isPaid ? (
                                  <>
                                    <span className="flex items-center gap-1"><Check size={11} /> Đã lĩnh</span>
                                    {payoutInfo?.paidAt && (
                                      <span className="text-[8.5px] font-semibold opacity-90">{formatShortPaidDate(payoutInfo.paidAt)}</span>
                                    )}
                                  </>
                                ) : (
                                  <span>Chưa lĩnh</span>
                                )}
                              </button>
                            </td>
                          </tr>
                        )})
                      )}
                    </tbody>
                    {filteredPayrollList.length > 0 && (
                      <tfoot className="bg-gradient-to-r from-stone-100 to-amber-50/40 border-t-2 border-stone-300 font-bold text-xs text-[#4B3621]">
                        <tr>
                          <td className="p-3 sm:p-4 uppercase font-black text-[#7c4831] sticky left-0 z-10 bg-stone-100 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] sm:shadow-none">
                            TỔNG CỘNG ({filteredPayrollList.length})
                          </td>
                          <td className="p-4 text-stone-400 font-semibold text-[11px]">—</td>
                          <td className="p-4 text-right text-stone-400 font-semibold text-[11px]">—</td>
                          <td className="p-4 text-right font-black text-[#7c4831]">{sumHours}h</td>
                          <td className="p-4 text-right font-black">{sumBaseSalary.toLocaleString("vi-VN")}đ</td>
                          <td className="p-4 text-right font-black text-blue-900">+{sumAllowance.toLocaleString("vi-VN")}đ</td>
                          <td className="p-4 text-right font-black text-emerald-700">+{sumBonus.toLocaleString("vi-VN")}đ</td>
                          <td className="p-4 text-right font-black text-rose-700">-{sumPenalty.toLocaleString("vi-VN")}đ</td>
                          <td className="p-4 text-right font-black text-amber-700">-{sumAdvance.toLocaleString("vi-VN")}đ</td>
                          <td className="p-4 text-right font-black text-sm text-[#7c4831] bg-[#7c4831]/10">
                            {sumFinal.toLocaleString("vi-VN")}đ
                          </td>
                          <td className="p-3 text-center font-black text-[11px] text-emerald-700 bg-emerald-50/50">
                            {(() => {
                              const activeMk = getActivePayrollMonthKey();
                              const mMap = monthlyPayrollPayouts[activeMk] || {};
                              const paidCount = filteredPayrollList.filter((emp: any) => !!mMap[emp.userId]?.paid).length;
                              return `${paidCount}/${filteredPayrollList.length} đã lĩnh`;
                            })()}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>

                {/* FOOTER WATERMARK TRÊN ẢNH XUẤT */}
                <div className="py-2.5 px-4 flex flex-wrap justify-between items-center text-[10px] font-bold text-stone-400 border-t border-stone-200 bg-stone-50/80">
                  <span>The Moods HRM • Hệ thống quản lý vận hành & tính lương F&B</span>
                  <span>Xuất bảng lương lúc: {new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} ngày {new Date().toLocaleDateString("vi-VN")}</span>
                </div>
              </div>

              {/* Detailed Attendance Logs Table */}
              <div className="card p-0 overflow-hidden border border-gray-150 shadow-sm bg-white mt-6">
                <div className="p-2 border-b border-gray-150 mb-1 flex justify-between items-center">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#7c4831]">Lịch sử chấm công</span>
                  <span className="text-[10px] font-semibold text-gray-500"></span>
                </div>

                <div className="overflow-x-auto w-full" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-x pan-y" }}>
                  <table className="w-full min-w-[800px] text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-gray-50 text-[#7c4831] uppercase text-[9px] font-black tracking-wider border-b border-gray-150">
                        <th className="p-4">Tên</th>
                        <th className="p-4">Ngày</th>
                        <th className="p-4">Ca</th>
                        <th className="p-4 text-center">Giờ vào</th>
                        <th className="p-4 text-center">Giờ ra</th>
                        <th className="p-4 text-center">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 font-semibold text-[#4B3621]">
                      {(() => {
                        const list = officialSchedulesList
                          .filter((s: any) => s.date >= payrollFromDate && s.date <= payrollToDate)
                          .filter((s: any) => {
                            if (!payrollStaffSearch.trim()) return true;
                            const query = payrollStaffSearch.trim().toLowerCase();
                            const cleanQuery = query.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
                            const name = (s.staffName || "").toLowerCase();
                            const cleanName = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
                            return cleanName.includes(cleanQuery) || name.includes(query);
                          });
                        if (list.length === 0) {
                          return (
                            <tr>
                              <td colSpan={6} className="p-8 text-center text-gray-400 italic">
                                {payrollStaffSearch.trim()
                                  ? `Không có dữ liệu ca trực & chấm công cho nhân viên khớp với "${payrollStaffSearch}".`
                                  : "Không có dữ liệu ca trực & chấm công trong khoảng thời gian này."}
                              </td>
                            </tr>
                          );
                        }
                        return list.map((s: any) => {
                          let lateInfo = "";
                          let earlyInfo = "";

                          if (s.checkInTime) {
                            // Parse times
                            const startParts = s.startTime.split(":");
                            const realParts = s.checkInTime.split(":");
                            const startMin = parseInt(startParts[0]) * 60 + parseInt(startParts[1]);
                            const realMin = parseInt(realParts[0]) * 60 + parseInt(realParts[1]);
                            if (realMin > startMin) {
                              lateInfo = `(Trễ ${realMin - startMin} phút)`;
                            } else if (startMin - realMin > 720) {
                              const diff = (realMin + 1440) - startMin;
                              if (diff > 0) {
                                lateInfo = `(Trễ ${diff} phút)`;
                              }
                            }
                          }

                          if (s.checkOutTime) {
                            const endParts = s.endTime.split(":");
                            const realParts = s.checkOutTime.split(":");
                            const endMin = parseInt(endParts[0]) * 60 + parseInt(endParts[1]);
                            const realMin = parseInt(realParts[0]) * 60 + parseInt(realParts[1]);
                            if (realMin < endMin) {
                              earlyInfo = `(Về sớm ${endMin - realMin} phút)`;
                            } else if (realMin - endMin > 720) {
                              const diff = (endMin + 1440) - realMin;
                              if (diff > 0) {
                                earlyInfo = `(Về sớm ${diff} phút)`;
                              }
                            }
                          }

                          return (
                            <tr key={s.id} className="hover:bg-gray-50/50 transition-colors">
                              <td className="p-4 uppercase tracking-tight font-black">{s.staffName}</td>
                              <td className="p-4 font-mono">{s.date}</td>
                              <td className="p-4 font-mono text-gray-600">{s.startTime} - {s.endTime}</td>
                              <td className="p-4 text-center font-mono font-black">
                                <span className="text-emerald-700">{s.checkInTime || "--:--"}</span>{" "}
                                {lateInfo && <span className="text-red-600 text-[10px] block font-bold">{lateInfo}</span>}
                              </td>
                              <td className="p-4 text-center font-mono font-black">
                                <span className="text-amber-700">{s.checkOutTime || "--:--"}</span>{" "}
                                {earlyInfo && <span className="text-[#92400E] text-[10px] block font-bold">{earlyInfo}</span>}
                              </td>
                              <td className="p-4 text-center">
                                {s.clockedOut ? (
                                  <span className="pill pill-green border border-emerald-200">Hoàn thành</span>
                                ) : s.clockedIn ? (
                                  <span className="pill pill-amber border border-amber-200">Đang làm việc</span>
                                ) : (
                                  <span className="pill pill-red border border-red-200">Vắng / Chưa checkin</span>
                                )}
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Tab 1: History of Rewards/Penalties */}
        {adjActiveTab === "history" && (
          <div className="space-y-6">
            {/* Form Adjustment */}
            <div className="card space-y-4 border border-gray-150">
              <div className="flex justify-between items-center border-b border-gray-100 pb-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7c4831] flex items-center gap-2">
                  <Plus size={15} /> {(editingAdjIndex !== null || editingAdjId !== null || editingAutoKey !== null) ? "Sửa Thưởng / Phạt Nhân Viên" : "Thêm Thưởng / Phạt"}
                </h3>
                {(editingAdjIndex !== null || editingAdjId !== null || editingAutoKey !== null) && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingAdjIndex(null);
                      setEditingAdjId(null);
                      setEditingAutoKey(null);
                      setNewAdjNote("");
                      setNewAdjDate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
                    }}
                    className="px-2 py-1 bg-gray-100 hover:bg-gray-200 rounded text-[10px] font-bold text-gray-500 uppercase transition-all cursor-pointer"
                  >
                    Hủy Sửa / Thêm Mới
                  </button>
                )}
              </div>

              {(editingAdjIndex !== null || editingAdjId !== null || editingAutoKey !== null) && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 font-bold">
                  ⚠️ Bạn đang chỉnh sửa một khoản thưởng/phạt. Sau khi sửa xong hãy bấm nút "Cập nhật điều chỉnh" bên dưới.
                </div>
              )}

              <form onSubmit={handleAddAdjustment} className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4 items-end">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Nhân viên áp dụng:</label>
                    {adjStaffSearch && (
                      <button
                        type="button"
                        onClick={() => setAdjStaffSearch("")}
                        className="text-[9.5px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Tìm tên nhân viên..."
                      value={adjStaffSearch}
                      onChange={e => setAdjStaffSearch(e.target.value)}
                      style={{ paddingLeft: "2.25rem", paddingRight: "2rem" }}
                      className="w-full py-1.5 text-xs font-semibold bg-white border border-stone-250 rounded-xl focus:outline-none focus:border-[#7c4831]"
                    />
                    {adjStaffSearch && (
                      <button
                        type="button"
                        onClick={() => setAdjStaffSearch("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs font-black cursor-pointer p-0.5"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <select
                    id="new-adj-employee-id"
                    value={newAdjEmployeeId}
                    onChange={e => setNewAdjEmployeeId(e.target.value)}
                    className="input w-full text-xs font-semibold bg-white"
                    required
                  >
                    <option value="">-- Chọn nhân viên --</option>
                    {staffList
                      .filter((s: any) => s.roleId === 3)
                      .filter((s: any) => {
                        if (!adjStaffSearch.trim()) return true;
                        const q = adjStaffSearch.trim().toLowerCase();
                        return (s.fullName || "").toLowerCase().includes(q) || (s.phoneNumber || "").includes(q);
                      })
                      .map((s: any) => (
                        <option key={s.id} value={s.id}>{s.fullName} ({s.phoneNumber})</option>
                      ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Hình thức điều chỉnh:</label>
                  <select
                    value={newAdjType}
                    onChange={e => setNewAdjType(e.target.value)}
                    className="input w-full text-xs font-semibold bg-white"
                  >
                    <option value="bonus">Thưởng (Bonus)</option>
                    <option value="penalty">Phạt (Penalty)</option>
                    <option value="advance">Tạm ứng lương (Advance)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Đơn vị tính:</label>
                  <select
                    value={newAdjUnit}
                    onChange={e => setNewAdjUnit(e.target.value)}
                    className="input w-full text-xs font-semibold bg-white"
                  >
                    <option value="co_dinh">Cố định (Flat)</option>
                    <option value="lan">Lần (Times)</option>
                    <option value="phut">Phút (Minutes)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Số lượng (Quantity):</label>
                  <input
                    type="number"
                    step="any"
                    value={newAdjQuantity}
                    onChange={e => setNewAdjQuantity(e.target.value)}
                    disabled={newAdjUnit === "co_dinh"}
                    className="input w-full text-xs font-semibold bg-white disabled:opacity-50"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Số tiền / Đơn vị (VNĐ):</label>
                  <input
                    type="number"
                    value={newAdjAmountPerUnit}
                    onChange={e => setNewAdjAmountPerUnit(e.target.value)}
                    placeholder="Ví dụ: 50000"
                    className="input w-full text-xs font-semibold bg-white"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Ngày áp dụng:</label>
                  <input
                    type="date"
                    value={newAdjDate}
                    onChange={e => setNewAdjDate(e.target.value)}
                    className="input w-full text-xs font-semibold bg-white"
                    required
                  />
                </div>

                <div className="space-y-1 md:col-span-3 lg:col-span-2">
                  <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Lý do điều chỉnh (Note):</label>
                  <input
                    type="text"
                    value={newAdjNote}
                    onChange={e => setNewAdjNote(e.target.value)}
                    placeholder="Ví dụ: Thưởng nóng hiệu suất tuần / Phạt nghỉ tự do"
                    className="input w-full text-xs font-semibold bg-white"
                    required
                  />
                </div>

                <button type="submit" className="btn btn-primary py-2.5 px-4 text-xs font-bold w-full cursor-pointer h-9">
                  {(editingAdjIndex !== null || editingAdjId !== null || editingAutoKey !== null) ? "Cập nhật điều chỉnh" : "Thêm điều chỉnh"}
                </button>
              </form>
            </div>

            {/* Grouped Adjustments Table */}
            <div className="card p-0 overflow-hidden border border-gray-150 bg-white shadow-sm">
              <div className="p-2 border-b border-gray-150 mb-1 flex justify-between items-center">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#7c4831] flex items-center gap-1.5">
                  <Users size={14} /> Danh sách Thưởng/Phạt
                </span>
              </div>
              <div className="overflow-x-auto w-full" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-x pan-y" }}>
                <table className="w-full min-w-[800px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-gray-50 text-[#7c4831] uppercase text-[9px] font-black tracking-wider border-b border-gray-150">
                      <th className="p-3">Tên</th>
                      <th className="p-3 text-right">Tổng Thưởng</th>
                      <th className="p-3 text-right">Tổng Phạt</th>
                      <th className="p-3 text-right">Tổng Tạm Ứng</th>
                      <th className="p-3 text-center">Số khoản ghi nhận</th>
                      <th className="p-3 text-center">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 font-semibold text-[#4B3621]">
                    {Object.keys(groupedAdjustments).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-gray-400 italic">Chưa có khoản thưởng/phạt riêng nào cho nhân viên.</td>
                      </tr>
                    ) : (
                      Object.values(groupedAdjustments).map((group: any) => (
                        <tr key={group.employeeKey} className="hover:bg-gray-50/50 transition-colors">
                          <td className="p-3 uppercase font-black tracking-tight">{group.employeeName}</td>
                          <td className="p-3 text-right text-emerald-600 font-bold">+{group.totalBonus.toLocaleString("vi-VN")}đ</td>
                          <td className="p-3 text-right text-red-600 font-bold">-{group.totalPenalty.toLocaleString("vi-VN")}đ</td>
                          <td className="p-3 text-right text-amber-700 font-bold">-{group.totalAdvance?.toLocaleString("vi-VN") || 0}đ</td>
                          <td className="p-3 text-center text-gray-500 font-bold">{group.adjustments.length}</td>
                          <td className="p-3 text-center">
                            <button
                              onClick={() => {
                                setSelectedAdjGroup(group);
                                setTimeout(() => {
                                  const detailsEl = document.getElementById("detailed-adj-section");
                                  if (detailsEl) {
                                    detailsEl.scrollIntoView({ behavior: "smooth", block: "start" });
                                  }
                                }, 50);
                              }}
                              className="px-2.5 py-1 rounded bg-[#7c4831]/10 hover:bg-[#7c4831]/20 text-[#7c4831] text-[10px] font-black uppercase transition-all cursor-pointer"
                              type="button"
                            >
                              Chi tiết
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Detailed Adjustments Table (Inline instead of Popup) */}
            {selectedAdjGroup && (() => {
              const currentGroupAdjs = selectedAdjGroup.adjustments || [];
              const totalBonus = currentGroupAdjs.filter((a: any) => a.Type === "bonus").reduce((sum: number, a: any) => sum + (a.Amount || (a.Quantity * a.AmountPerUnit) || 0), 0);
              const totalPenalty = currentGroupAdjs.filter((a: any) => a.Type === "penalty").reduce((sum: number, a: any) => sum + (a.Amount || (a.Quantity * a.AmountPerUnit) || 0), 0);
              const totalAdvance = currentGroupAdjs.filter((a: any) => a.Type === "advance").reduce((sum: number, a: any) => sum + (a.Amount || (a.Quantity * a.AmountPerUnit) || 0), 0);

              return (
                <div id="detailed-adj-section" className="card p-0 overflow-hidden border border-[#7c4831]/20 bg-white shadow-md anim-fadeUp mt-4">
                  <div className="p-4 border-b border-gray-150 bg-gradient-to-r from-[#FAF9F6] to-[#F5EDE4] flex justify-between items-center">
                    <div>
                      <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#7c4831] flex items-center gap-1.5">
                        <Users size={16} /> Chi Tiết Các Khoản Thưởng / Phạt Riêng
                      </h3>
                      <p className="text-[10px] font-bold text-gray-500 uppercase mt-0.5 mb-1.5">{selectedAdjGroup.employeeName}</p>
                      <div className="flex flex-wrap gap-2">
                        <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100 shadow-xs">Tổng thưởng: +{totalBonus.toLocaleString("vi-VN")}đ</span>
                        <span className="text-[10px] font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded border border-red-100 shadow-xs">Tổng phạt: -{totalPenalty.toLocaleString("vi-VN")}đ</span>
                        {totalAdvance > 0 && <span className="text-[10px] font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded border border-amber-100 shadow-xs">Tạm ứng: {totalAdvance.toLocaleString("vi-VN")}đ</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setSelectedAdjGroup(null); }}
                      className="px-2.5 py-1 rounded bg-gray-100 hover:bg-gray-200 text-gray-600 text-[10px] font-black uppercase transition-all cursor-pointer border border-gray-200"
                    >
                      Đóng / Ẩn chi tiết
                    </button>
                  </div>

                  <div className="overflow-x-auto w-full" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-x pan-y" }}>
                    <table className="w-full min-w-[800px] text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-gray-50 text-[#7c4831] uppercase text-[9px] font-black tracking-wider border-b border-gray-150">
                          <th className="p-3">Ngày</th>
                          <th className="p-3">Loại</th>
                          <th className="p-3">Chi tiết đơn vị</th>
                          <th className="p-3 text-right">Tổng số tiền</th>
                          <th className="p-3">Ghi chú</th>
                          <th className="p-3 text-center">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 font-semibold text-[#4B3621]">
                        {currentGroupAdjs.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-4 text-center text-gray-400 italic">Không có dữ liệu thưởng phạt riêng.</td>
                          </tr>
                        ) : (
                          currentGroupAdjs.map((item: any, idx: number) => {
                            const amount = item.Amount || (item.Quantity * item.AmountPerUnit) || 0;
                            const originalIndex = item.originalIndex;
                            return (
                              <tr key={idx} className="hover:bg-gray-50/50 transition-colors">
                                <td className="p-3 whitespace-nowrap">{item.Date}</td>
                                <td className="p-3">
                                  <span className={`pill ${item.Type === "bonus" ? "pill-green" : item.Type === "advance" ? "pill-amber" : "pill-red"} border text-[8px] font-black uppercase`}>
                                    {item.Type === "bonus" ? "Thưởng" : item.Type === "advance" ? "Tạm ứng" : "Phạt"}
                                  </span>
                                </td>
                                <td className="p-3 text-gray-500 font-medium whitespace-nowrap">
                                  {item.Unit === "co_dinh"
                                    ? "Số tiền cố định"
                                    : item.Unit
                                      ? `${item.Quantity} ${item.Unit === "lan" ? "lần" : "phút"} x ${(item.AmountPerUnit || 0).toLocaleString("vi-VN")}đ`
                                      : "Hệ thống tính toán"}
                                </td>
                                <td className={`p-3 text-right font-bold whitespace-nowrap ${item.Type === "bonus" ? "text-emerald-600" : item.Type === "advance" ? "text-amber-600" : "text-red-600"}`}>
                                  {item.Type === "bonus" ? "+" : "-"}{amount.toLocaleString("vi-VN")}đ
                                </td>
                                <td className="p-3 italic text-gray-650 max-w-[150px] truncate" title={item.Note}>{item.Note}</td>
                                <td className="p-3 text-center space-x-2.5">
                                  {item.IsAuto ? (
                                    <>
                                      <button
                                        onClick={() => {
                                          setNewAdjEmployeeId(item.EmployeeId || "");
                                          setNewAdjType(item.Type || "bonus");
                                          setNewAdjUnit(item.Unit || "co_dinh");
                                          setNewAdjQuantity("1");
                                          setNewAdjAmountPerUnit(String(item.Amount || 50000));
                                          setNewAdjDate(item.Date || (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })());
                                          setNewAdjNote(item.Note || "");
                                          setEditingAdjIndex(null);
                                          setEditingAdjId(null);
                                          setEditingAutoKey(item.AutoKey);
                                          setSelectedAdjGroup(null);
                                          const formElement = document.getElementById("new-adj-employee-id");
                                          if (formElement) {
                                            formElement.scrollIntoView({ behavior: "smooth", block: "center" });
                                          }
                                        }}
                                        className="text-xs font-bold text-amber-700 hover:underline cursor-pointer"
                                        type="button"
                                      >
                                        Sửa
                                      </button>
                                      <button
                                        onClick={async () => {
                                          if (!confirm("Hủy khoản thưởng/phạt tự động này?")) return;
                                          const autoKey = item.AutoKey;
                                          const autoRef = item.AutoKey ? `LATE_${item.EmployeeId}_${item.Date}_${item.AutoKey.split("_")[2]}` : `LATE_${item.EmployeeId}_${item.Date}`;
                                          const newOverride = {
                                            EmployeeId: item.EmployeeId,
                                            EmployeeName: item.EmployeeName,
                                            Date: item.Date,
                                            Type: item.Type,
                                            IsAutoOverride: true,
                                            OverrideKey: autoKey,
                                            AutoKey: autoKey,
                                            AutoRef: autoRef,
                                            Amount: 0,
                                            Note: "Đã hủy (Hệ thống tự động)",
                                            Quantity: 0,
                                            AmountPerUnit: 0,
                                            Unit: "co_dinh"
                                          };
                                          const updated = [...adjustmentsList, newOverride];
                                          setAdjustmentsList(updated);
                                          setSelectedAdjGroup(null);
                                          try {
                                            const res = await fetch(`${getApiBaseUrl()}/api/attendance/config?locationId=${activeLocation?.id || "govap-branch"}`, {
                                              method: "POST",
                                              headers: { "Content-Type": "application/json" },
                                              body: JSON.stringify([{ configKey: "Adjustments", configValue: JSON.stringify(updated), description: "Danh sách thưởng phạt riêng của nhân viên (JSON)" }])
                                            });
                                            if (res.ok) {
                                              if (typeof fetchHrmConfigs === "function") fetchHrmConfigs();
                                              if (typeof fetchPayrollData === "function") fetchPayrollData();
                                            }
                                          } catch (err) { console.error(err); }
                                        }}
                                        className="text-xs font-bold text-red-600 hover:underline cursor-pointer"
                                        type="button"
                                      >
                                        Xóa
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        onClick={() => {
                                          setNewAdjEmployeeId(item.EmployeeId || "");
                                          setNewAdjType(item.Type || "bonus");
                                          setNewAdjUnit(item.Unit || "co_dinh");
                                          setNewAdjQuantity(String(item.Quantity || 1));
                                          setNewAdjAmountPerUnit(String(item.AmountPerUnit !== undefined && item.AmountPerUnit !== null ? item.AmountPerUnit : (item.Amount || 50000)));
                                          setNewAdjDate(item.Date || (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })());
                                          setNewAdjNote(item.Note || "");
                                          setEditingAdjIndex(originalIndex);
                                          setEditingAdjId(item.Id || item.id || null);
                                          setEditingAutoKey(null);
                                          setSelectedAdjGroup(null);

                                          const formElement = document.getElementById("new-adj-employee-id");
                                          if (formElement) {
                                            formElement.scrollIntoView({ behavior: "smooth", block: "center" });
                                          }
                                        }}
                                        className="text-xs font-bold text-amber-700 hover:underline cursor-pointer"
                                        type="button"
                                      >
                                        Sửa
                                      </button>
                                      <button
                                        onClick={async () => {
                                          await handleDeleteAdjustment(item, originalIndex);
                                        }}
                                        className="text-xs font-bold text-red-600 hover:underline cursor-pointer"
                                        type="button"
                                      >
                                        Xóa
                                      </button>
                                    </>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* Tab 2: Rules */}
        {adjActiveTab === "rules" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 anim-fadeUp">
            <div className="card space-y-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
                <Gift size={16} className="text-[#7c4831]" /> Quy đổi Loyalty
              </h3>
              <div className="p-4 rounded-2xl bg-[#FAF9F6] border border-gray-100/60 space-y-3.5 text-xs font-bold shadow-xs">
                <div className="flex justify-between items-center"><span className="text-[#4B3621]/60 uppercase tracking-wider">Quy cách tích điểm:</span><span className="text-xs  text-[#4B3621]">50.000 VNĐ = 1 Điểm</span></div>
                <div className="flex justify-between items-center"><span className="text-[#4B3621]/60 uppercase tracking-wider">Quy cách đổi quà:</span><span className="text-xs  text-[#4B3621]">10 Điểm = Voucher 55K</span></div>
              </div>
            </div>

            <div className="card space-y-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
                <Settings size={16} className="text-[#7c4831]" /> Quản lý HRM
              </h3>
              <div className="p-4 rounded-2xl bg-[#FAF9F6] border border-gray-100/60 space-y-3.5 text-xs font-bold shadow-xs">
                <div className="flex justify-between items-center"><span className="text-[#4B3621]/60 uppercase tracking-wider">Mức phạt mốc đầu:</span><span className="text-sm text-[#4B3621]">{(Number(latePenaltyBaseAmount) || 50000).toLocaleString("vi-VN")}đ (trễ {latePenaltyStartMinutes}m)</span></div>
                <div className="flex justify-between items-center"><span className="text-[#4B3621]/60 uppercase tracking-wider">Hệ số phạt tăng:</span><span className="text-sm text-[#4B3621]">x{latePenaltyMultiplier} (mỗi {latePenaltyIntervalMinutes}m)</span></div>
                <div className="flex justify-between items-center"><span className="text-[#4B3621]/60 uppercase tracking-wider">Giới hạn tối đa:</span><span className="text-sm text-[#4B3621]">{(Number(latePenaltyMaxAmount) || 500000).toLocaleString("vi-VN")}đ</span></div>
                <div className="flex justify-between items-center"><span className="text-[#4B3621]/60 uppercase tracking-wider">Phụ cấp bảo vệ:</span><span className="text-sm font-extrabold text-blue-900">+{Number(securityAllowancePerHour || 2000).toLocaleString("vi-VN")}đ/giờ</span></div>
                <div className="flex justify-between items-center"><span className="text-[#4B3621]/60 uppercase tracking-wider">Phụ cấp ca khuya:</span><span className="text-sm font-extrabold text-purple-900">+{Number(nightAllowancePerHour || 5000).toLocaleString("vi-VN")}đ/giờ</span></div>
              </div>
            </div>

            <div className="card space-y-4 md:col-span-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
                <Settings size={16} className="text-[#7c4831]" /> Cấu hình Phạt đi trễ
              </h3>
              <form onSubmit={handleSaveHrmConfigs} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Bắt đầu phạt (Số phút trễ):</label>
                    <input
                      type="number"
                      value={latePenaltyStartMinutes}
                      onChange={e => setLatePenaltyStartMinutes(e.target.value)}
                      placeholder="Ví dụ: 10"
                      className="input w-full text-xs font-semibold"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Số tiền phạt mốc đầu (VNĐ):</label>
                    <input
                      type="number"
                      value={latePenaltyBaseAmount}
                      onChange={e => setLatePenaltyBaseAmount(e.target.value)}
                      placeholder="Ví dụ: 50000"
                      className="input w-full text-xs font-semibold"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Khoảng tăng trễ (Phút):</label>
                    <input
                      type="number"
                      value={latePenaltyIntervalMinutes}
                      onChange={e => setLatePenaltyIntervalMinutes(e.target.value)}
                      placeholder="Ví dụ: 10"
                      className="input w-full text-xs font-semibold"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Hệ số nhân (Lũy tiến):</label>
                    <input
                      type="number"
                      step="0.1"
                      value={latePenaltyMultiplier}
                      onChange={e => setLatePenaltyMultiplier(e.target.value)}
                      placeholder="Ví dụ: 2"
                      className="input w-full text-xs font-semibold"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Giới hạn phạt tối đa (VNĐ):</label>
                    <input
                      type="number"
                      value={latePenaltyMaxAmount}
                      onChange={e => setLatePenaltyMaxAmount(e.target.value)}
                      placeholder="Ví dụ: 500000"
                      className="input w-full text-xs font-semibold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Phụ cấp bảo vệ (VNĐ/giờ):</label>
                    <input
                      type="number"
                      value={securityAllowancePerHour}
                      onChange={e => setSecurityAllowancePerHour(e.target.value)}
                      placeholder="Ví dụ: 2000"
                      className="input w-full text-xs font-semibold"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Phụ cấp ca khuya (VNĐ/giờ):</label>
                    <input
                      type="number"
                      value={nightAllowancePerHour}
                      onChange={e => setNightAllowancePerHour(e.target.value)}
                      placeholder="Ví dụ: 5000"
                      className="input w-full text-xs font-semibold"
                      required
                    />
                  </div>
                </div>

                <div className="p-3.5 bg-[#FAF9F6] border border-gray-150 rounded-2xl text-[11px] font-medium text-gray-500 leading-relaxed space-y-1">
                  <div><strong>Giải thích công thức:</strong> Đi trễ dưới <strong>{latePenaltyStartMinutes} phút</strong> không phạt.</div>
                  <div>Trễ từ <strong>{latePenaltyStartMinutes} phút</strong> trở đi sẽ phạt mốc đầu là <strong>{(Number(latePenaltyBaseAmount) || 0).toLocaleString("vi-VN")} VNĐ</strong>.</div>
                  <div>Cứ mỗi <strong>{latePenaltyIntervalMinutes} phút</strong> tăng thêm thì số tiền phạt sẽ nhân lên <strong>{latePenaltyMultiplier} lần</strong> (hệ số lũy tiến hình học).</div>
                  <div>Phạt đi trễ cho một ca làm việc sẽ <strong>không vượt quá {(Number(latePenaltyMaxAmount) || 500000).toLocaleString("vi-VN")} VNĐ</strong>.</div>
                  <div>🛡️ <strong>Phụ cấp bảo vệ:</strong> Nhân viên được chọn làm bảo vệ trong ca trực sẽ được cộng thêm <strong>{(Number(securityAllowancePerHour) || 0).toLocaleString("vi-VN")} VNĐ/giờ</strong> vào lương ca làm việc.</div>
                  <div>🌙 <strong>Phụ cấp ca khuya:</strong> Nhân viên được chọn làm ca khuya sẽ được cộng thêm <strong>{(Number(nightAllowancePerHour) || 0).toLocaleString("vi-VN")} VNĐ/giờ</strong> vào lương ca làm việc.</div>
                </div>

                <button type="submit" className="btn btn-primary py-2.5 px-6 text-xs font-bold cursor-pointer">
                  Lưu cấu hình phạt đi trễ
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Tab 3: Holidays list & form */}
        {adjActiveTab === "holidays" && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 anim-fadeUp">
            {/* Form Holiday */}
            <div className="card space-y-4 h-fit border border-gray-150 bg-white">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7c4831] border-b border-gray-100 pb-3 flex items-center gap-2">
                <Calendar size={15} /> Thêm Ngày Nghỉ Lễ Mới
              </h3>
              <form onSubmit={handleAddDetailedHoliday} className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Ngày nghỉ lễ:</label>
                  <input
                    type="date"
                    value={newHolidayDate}
                    onChange={e => setNewHolidayDate(e.target.value)}
                    className="input w-full text-xs font-semibold bg-white"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Ghi chú tên ngày lễ:</label>
                  <input
                    type="text"
                    value={newHolidayNote}
                    onChange={e => setNewHolidayNote(e.target.value)}
                    placeholder="Ví dụ: Tết Dương Lịch"
                    className="input w-full text-xs font-semibold bg-white"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Hệ số lương ngày này (ví dụ x2, x3):</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newHolidayMultiplier}
                    onChange={e => setNewHolidayMultiplier(e.target.value)}
                    placeholder="Ví dụ: 2.0"
                    className="input w-full text-xs font-semibold bg-white"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Hoặc thưởng thêm cố định (VNĐ):</label>
                  <input
                    type="number"
                    value={newHolidayFlatBonus}
                    onChange={e => setNewHolidayFlatBonus(e.target.value)}
                    placeholder="Ví dụ: 100000"
                    className="input w-full text-xs font-semibold bg-white"
                    required
                  />
                </div>
                <button type="submit" className="btn btn-primary py-2 px-4 text-xs font-bold w-full cursor-pointer">
                  Thêm ngày lễ
                </button>
              </form>
            </div>

            {/* List Holidays */}
            <div className="card p-0 lg:col-span-2 overflow-hidden border border-gray-150 bg-white">
              <div className="p-2 border-b border-gray-150 mb-1 flex justify-between items-center">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#7c4831] flex items-center gap-1.5">
                  <Calendar size={14} /> Danh sách ngày nghỉ lễ chi tiết ({detailedHolidaysList.length})
                </span>
              </div>
              <div className="overflow-x-auto w-full" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-x pan-y" }}>
                <table className="w-full min-w-[800px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-gray-50 text-[#7c4831] uppercase text-[9px] font-black tracking-wider border-b border-gray-150">
                      <th className="p-3">Ngày lễ</th>
                      <th className="p-3">Mô tả / Tên ngày lễ</th>
                      <th className="p-3 text-center">Hệ số lương</th>
                      <th className="p-3 text-center">Thưởng cố định</th>
                      <th className="p-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 font-semibold text-[#4B3621]">
                    {detailedHolidaysList.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-gray-400 italic">Chưa có ngày lễ nào được thiết lập.</td>
                      </tr>
                    ) : (
                      detailedHolidaysList.map((h: any, idx: number) => (
                        <tr key={idx} className="hover:bg-gray-50/50 transition-colors">
                          <td className="p-3  text-xs text-[#7c4831]">{h.Date}</td>
                          <td className="p-3 text-xs">{h.Note}</td>
                          <td className="p-3 text-center text-xs">x{h.Multiplier ?? "2.0"}</td>
                          <td className="p-3 text-center text-xs">{(h.FlatBonus ?? 0).toLocaleString("vi-VN")}đ</td>
                          <td className="p-3 text-right">
                            <button
                              onClick={() => handleDeleteDetailedHoliday(idx)}
                              className="text-xs font-bold text-red-600 hover:underline cursor-pointer"
                              type="button"
                            >
                              Xóa
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: Staff Wage Periods (Lịch sử mức lương theo thời kỳ) */}
        {adjActiveTab === "wage_periods" && (
          <div className="space-y-6">
            {/* Guide banner */}
            <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200/80 rounded-2xl p-4 text-xs text-[#7c4831]">
              <div className="flex items-start gap-2.5">
                <span className="text-base leading-none">💡</span>
                <div>
                  <h4 className="font-extrabold text-[#7c4831] uppercase tracking-wider text-[11px] mb-1">
                    Cơ chế tính lương theo từng thời kỳ
                  </h4>
                  <p className="text-[#4B3621] leading-relaxed">
                    Khi nhân viên được tăng lương hoặc điều chỉnh mức lương theo giai đoạn (ví dụ: thử việc, chính thức, tăng lương định kỳ), hệ thống sẽ tự động áp dụng đúng mức lương tương ứng với ngày diễn ra ca làm việc.
                    Các ca làm việc trong quá khứ sẽ giữ nguyên mức lương cũ mà không bị thay đổi. Phụ cấp ca đêm và phụ cấp bảo vệ được tính cộng thêm riêng biệt.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Form Create/Edit Wage Period */}
              <div className="card p-5 border border-gray-150 bg-white space-y-4">
                <div className="border-b border-gray-150 pb-3 flex justify-between items-center">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#7c4831] flex items-center gap-1.5">
                    <DollarSign size={14} /> {editingWageId ? "Cập nhật mức lương" : "Thiết lập thời kỳ lương mới"}
                  </span>
                  {editingWageId && (
                    <button
                      type="button"
                      onClick={handleCancelEditWage}
                      className="text-[11px] font-bold text-gray-500 hover:text-gray-800 underline cursor-pointer"
                    >
                      Hủy bỏ
                    </button>
                  )}
                </div>

                <form onSubmit={handleSaveWagePeriod} className="space-y-3.5 text-xs font-semibold">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-[11px] font-bold text-[#7c4831] uppercase">
                        Nhân viên <span className="text-red-500">*</span>
                      </label>
                      {wageStaffSearch && (
                        <button
                          type="button"
                          onClick={() => setWageStaffSearch("")}
                          className="text-[9.5px] font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          ✕ Xóa tìm
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Tìm nhanh tên nhân viên..."
                        value={wageStaffSearch}
                        onChange={e => setWageStaffSearch(e.target.value)}
                        style={{ paddingLeft: "2.25rem", paddingRight: "2rem" }}
                        className="w-full py-1.5 text-xs bg-white border border-gray-250 rounded-xl focus:outline-none focus:border-[#7c4831]"
                      />
                      {wageStaffSearch && (
                        <button
                          type="button"
                          onClick={() => setWageStaffSearch("")}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs font-black cursor-pointer p-0.5"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                    <select
                      value={wageStaffId}
                      onChange={(e) => setWageStaffId(e.target.value)}
                      required
                      className="w-full bg-[#FAF9F6] border border-gray-200 rounded-xl p-2.5 text-xs text-[#4B3621] focus:outline-none focus:border-[#7c4831]"
                    >
                      <option value="">-- Chọn nhân viên --</option>
                      {staffList
                        .filter((st: any) => {
                          if (!wageStaffSearch.trim()) return true;
                          const q = wageStaffSearch.trim().toLowerCase();
                          return (st.fullName || "").toLowerCase().includes(q) || (st.phoneNumber || st.phone || "").includes(q);
                        })
                        .map((st: any) => (
                          <option key={st.id} value={st.id}>
                            {st.fullName} ({st.role === "admin" ? "Quản lý" : "Nhân viên"}) - Mặc định: {(st.hourlyWage || 25000).toLocaleString("vi-VN")}đ/h
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#7c4831] uppercase mb-1">
                      Mức lương theo giờ (VNĐ/h) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      step="1000"
                      min="1000"
                      placeholder="VD: 28000"
                      value={wageAmount}
                      onChange={(e) => setWageAmount(e.target.value)}
                      required
                      className="w-full bg-[#FAF9F6] border border-gray-200 rounded-xl p-2.5 text-xs text-[#4B3621] focus:outline-none focus:border-[#7c4831]"
                    />
                    {wageAmount && !isNaN(Number(wageAmount)) && (
                      <p className="text-[10px] text-gray-500 mt-1">
                        ≈ {Number(wageAmount).toLocaleString("vi-VN")} đ/giờ
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#7c4831] uppercase mb-1.5">
                      Kiểu áp dụng
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 bg-[#FAF9F6] p-1 rounded-xl border border-gray-200">
                      <button
                        type="button"
                        onClick={() => {
                          setWageMode("continuous");
                          setWageToDate("");
                        }}
                        className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold uppercase tracking-tight transition-all cursor-pointer ${
                          wageMode === "continuous"
                            ? "bg-[#7c4831] text-white shadow-xs"
                            : "text-[#7c4831]/70 hover:bg-white"
                        }`}
                      >
                        Thay đổi 1 lần (Từ ngày...)
                      </button>
                      <button
                        type="button"
                        onClick={() => setWageMode("range")}
                        className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold uppercase tracking-tight transition-all cursor-pointer ${
                          wageMode === "range"
                            ? "bg-[#7c4831] text-white shadow-xs"
                            : "text-[#7c4831]/70 hover:bg-white"
                        }`}
                      >
                        Theo giai đoạn (Từ - Đến)
                      </button>
                    </div>
                  </div>

                  {wageMode === "continuous" ? (
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-[#7c4831] uppercase">
                        Áp dụng từ ngày <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="date"
                        value={wageFromDate}
                        onChange={(e) => setWageFromDate(e.target.value)}
                        required
                        className="w-full bg-[#FAF9F6] border border-gray-200 rounded-xl p-2 text-xs text-[#4B3621] focus:outline-none focus:border-[#7c4831]"
                      />
                      <div className="p-2 rounded-xl bg-emerald-50/70 border border-emerald-200/70 text-[10px] text-emerald-800 font-semibold leading-relaxed">
                        💡 Thay thế mức lương cũ và áp dụng liên tục từ ngày này cho tới lần cập nhật tiếp theo (tự động đóng mốc cũ trước đó).
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-bold text-[#7c4831] uppercase mb-1">
                            Từ ngày <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="date"
                            value={wageFromDate}
                            onChange={(e) => setWageFromDate(e.target.value)}
                            required
                            className="w-full bg-[#FAF9F6] border border-gray-200 rounded-xl p-2 text-xs text-[#4B3621] focus:outline-none focus:border-[#7c4831]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#7c4831] uppercase mb-1">
                            Đến ngày <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="date"
                            value={wageToDate}
                            onChange={(e) => setWageToDate(e.target.value)}
                            required
                            className="w-full bg-[#FAF9F6] border border-gray-200 rounded-xl p-2 text-xs text-[#4B3621] focus:outline-none focus:border-[#7c4831]"
                          />
                        </div>
                      </div>
                      <p className="text-[10px] text-gray-500 italic">
                        * Phù hợp cho giai đoạn thử việc hoặc tăng lương tạm thời trong khoảng ngày cố định.
                      </p>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-[#7c4831] uppercase mb-1">
                      Ghi chú / Lý do điều chỉnh
                    </label>
                    <input
                      type="text"
                      placeholder="VD: Hết thử việc lên chính thức, Tăng lương T11..."
                      value={wageNote}
                      onChange={(e) => setWageNote(e.target.value)}
                      className="w-full bg-[#FAF9F6] border border-gray-200 rounded-xl p-2.5 text-xs text-[#4B3621] focus:outline-none focus:border-[#7c4831]"
                    />
                  </div>

                  <div className="pt-2 flex gap-2">
                    {editingWageId && (
                      <button
                        type="button"
                        onClick={handleCancelEditWage}
                        className="px-3 py-2.5 rounded-xl font-bold text-xs border border-gray-200 text-gray-600 hover:bg-gray-100 cursor-pointer"
                      >
                        Hủy
                      </button>
                    )}
                    <button
                      type="submit"
                      className="flex-1 bg-[#7c4831] text-white py-2.5 rounded-xl font-black uppercase text-xs tracking-wider hover:bg-[#633824] transition-all shadow-sm cursor-pointer"
                    >
                      {editingWageId ? "Cập nhật thời kỳ lương" : "Lưu điều chỉnh lương"}
                    </button>
                  </div>
                </form>
              </div>

              {/* Table List Wage Periods */}
              <div className="card p-0 lg:col-span-2 overflow-hidden border border-gray-150 bg-white flex flex-col">
                <div className="p-3 border-b border-gray-150 flex flex-wrap justify-between items-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#7c4831] flex items-center gap-1.5">
                    <Clock size={14} /> Danh sách lịch sử mức lương ({staffWagePeriodsList.length})
                  </span>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="Tìm theo tên nhân viên / ghi chú..."
                      value={wageSearchQuery}
                      onChange={(e) => setWageSearchQuery(e.target.value)}
                      className="bg-[#FAF9F6] border border-gray-200 rounded-xl px-2.5 py-1 text-[11px] text-[#4B3621] placeholder-gray-400 focus:outline-none focus:border-[#7c4831] w-56"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto w-full flex-1" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-x pan-y" }}>
                  <table className="w-full min-w-[700px] text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-gray-50 text-[#7c4831] uppercase text-[9px] font-black tracking-wider border-b border-gray-150">
                        <th className="p-3">Nhân viên</th>
                        <th className="p-3 text-right">Mức lương / giờ</th>
                        <th className="p-3 text-center">Thời gian áp dụng</th>
                        <th className="p-3 text-center">Trạng thái</th>
                        <th className="p-3">Ghi chú</th>
                        <th className="p-3 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 font-semibold text-[#4B3621]">
                      {staffWagePeriodsList.filter((item: any) => {
                        if (!wageSearchQuery.trim()) return true;
                        const q = wageSearchQuery.toLowerCase();
                        return (
                          (item.employeeName && item.employeeName.toLowerCase().includes(q)) ||
                          (item.employeeId && item.employeeId.toLowerCase().includes(q)) ||
                          (item.note && item.note.toLowerCase().includes(q))
                        );
                      }).length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-8 text-center text-gray-400 italic">
                            {wageSearchQuery ? "Không tìm thấy dữ liệu phù hợp." : "Chưa có thiết lập thời kỳ lương nào. Hãy tạo mốc lương đầu tiên ở khung bên trái!"}
                          </td>
                        </tr>
                      ) : (
                        staffWagePeriodsList
                          .filter((item: any) => {
                            if (!wageSearchQuery.trim()) return true;
                            const q = wageSearchQuery.toLowerCase();
                            return (
                              (item.employeeName && item.employeeName.toLowerCase().includes(q)) ||
                              (item.employeeId && item.employeeId.toLowerCase().includes(q)) ||
                              (item.note && item.note.toLowerCase().includes(q))
                            );
                          })
                          .slice()
                          .sort((a: any, b: any) => (b.fromDate || "").localeCompare(a.fromDate || ""))
                          .map((item: any) => {
                            const todayStr = getVnTodayStr();
                            const isUpcoming = item.fromDate && item.fromDate > todayStr;
                            const isExpired = item.toDate && item.toDate < todayStr;
                            const isCurrent = !isUpcoming && !isExpired;

                            return (
                              <tr key={item.id} className="hover:bg-gray-50/50 transition-colors">
                                <td className="p-3 font-black text-xs text-[#7c4831]">
                                  {item.employeeName || item.employeeId}
                                </td>
                                <td className="p-3 text-right font-black text-xs text-blue-900">
                                  {(item.hourlyWage || 0).toLocaleString("vi-VN")}đ/h
                                </td>
                                <td className="p-3 text-center text-xs">
                                  <span className="font-bold">{item.fromDate}</span>
                                  <span className="text-gray-400 mx-1">→</span>
                                  {item.toDate ? (
                                    <span className="font-bold">{item.toDate}</span>
                                  ) : (
                                    <span className="inline-block bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded-md text-[10px] font-bold">
                                      Cho tới lần cập nhật tiếp theo
                                    </span>
                                  )}
                                </td>
                                <td className="p-3 text-center text-[10px]">
                                  {isCurrent && (
                                    <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-bold inline-flex items-center gap-1">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Đang áp dụng
                                    </span>
                                  )}
                                  {isUpcoming && (
                                    <span className="bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full font-bold inline-flex items-center gap-1">
                                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span> Sắp áp dụng
                                    </span>
                                  )}
                                  {isExpired && (
                                    <span className="bg-gray-100 text-gray-500 border border-gray-200 px-2 py-0.5 rounded-full font-bold inline-flex items-center gap-1">
                                      <span className="w-1.5 h-1.5 rounded-full bg-gray-400"></span> Đã kết thúc
                                    </span>
                                  )}
                                </td>
                                <td className="p-3 text-xs text-gray-600 max-w-[200px] truncate" title={item.note || ""}>
                                  {item.note || "—"}
                                </td>
                                <td className="p-3 text-right space-x-2">
                                  <button
                                    type="button"
                                    onClick={() => handleEditWagePeriod(item)}
                                    className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
                                  >
                                    Sửa
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteWagePeriod(item.id)}
                                    className="text-xs font-bold text-red-600 hover:underline cursor-pointer"
                                  >
                                    Xóa
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>
    );
  };

  // === CONFIGURATION ===
  const ConfigView = () => {
    return (
      <div className="space-y-6 anim-fadeUp text-[#4B3621]">
        <div className="border-b border-gray-200/50 pb-4">
          <h2 className="text-2xl font-black uppercase tracking-tight text-[#7c4831]">Cấu Hình Hệ Thống</h2>
          <p className="text-xs font-bold text-[#7c4831]/60 uppercase mt-0.5">Quản lý định vị GPS, đăng ký ca rảnh và bảo mật sinh trắc học</p>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-gray-150 pb-3 mb-4">
          <button
            onClick={() => setConfigActiveTab("gps")}
            type="button"
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all ${configActiveTab === "gps"
              ? "bg-[#7c4831] text-white shadow-xs"
              : "bg-[#FAF9F6] text-[#4B3621] hover:bg-[#7c4831]/5 border border-gray-200/50"
              }`}
          >
            Vị trí GPS & Bản đồ
          </button>
          <button
            onClick={() => setConfigActiveTab("biometrics")}
            type="button"
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all ${configActiveTab === "biometrics"
              ? "bg-[#7c4831] text-white shadow-xs"
              : "bg-[#FAF9F6] text-[#4B3621] hover:bg-[#7c4831]/5 border border-gray-200/50"
              }`}
          >
            Bảo mật sinh trắc học
          </button>
          <button
            onClick={() => setConfigActiveTab("pin")}
            type="button"
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all ${configActiveTab === "pin"
              ? "bg-[#7c4831] text-white shadow-xs"
              : "bg-[#FAF9F6] text-[#4B3621] hover:bg-[#7c4831]/5 border border-gray-200/50"
              }`}
          >
            Thay đổi mã PIN
          </button>
        </div>

        {/* Tab 2: GPS Config */}
        {configActiveTab === "gps" && (
          <div className="card space-y-4 border border-gray-150 bg-white anim-fadeUp">
            <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
              <MapPin size={16} className="text-[#7c4831]" /> Cấu hình vị trí GPS & Bản đồ giới hạn check-in
            </h3>
            <p className="text-[11px] text-gray-500 font-semibold">
              Click hoặc kéo thả ghim trên bản đồ dưới đây để xác định tọa độ của quán. Nhân viên chỉ có thể check-in khi đứng trong vòng tròn bán kính cho phép.
            </p>
            <form onSubmit={handleSaveHrmConfigs} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Vĩ độ (Latitude):</label>
                  <input
                    type="number"
                    step="0.000001"
                    value={gpsLatitude}
                    onChange={e => setGpsLatitude(e.target.value)}
                    placeholder="Ví dụ: 10.8315"
                    className="input w-full text-xs font-semibold bg-white"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Kinh độ (Longitude):</label>
                  <input
                    type="number"
                    step="0.000001"
                    value={gpsLongitude}
                    onChange={e => setGpsLongitude(e.target.value)}
                    placeholder="Ví dụ: 106.6645"
                    className="input w-full text-xs font-semibold bg-white"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Bán kính check-in cho phép (Mét):</label>
                  <input
                    type="number"
                    value={gpsRadius}
                    onChange={e => setGpsRadius(e.target.value)}
                    placeholder="Ví dụ: 50"
                    className="input w-full text-xs font-semibold bg-white"
                    required
                  />
                </div>
              </div>

              {/* Tìm kiếm địa chỉ */}
              <div className="space-y-1.5 pt-1">
                <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Tìm kiếm địa chỉ nhanh:</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    placeholder="Ví dụ: 123 Nguyễn Văn Cừ, Gò Vấp, Hồ Chí Minh"
                    value={addressSearchQuery}
                    onChange={e => setAddressSearchQuery(e.target.value)}
                    className="input flex-grow text-xs font-semibold bg-white"
                    onKeyDown={e => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddressSearch(e as any);
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleAddressSearch}
                    disabled={searchLoading}
                    className="btn btn-ghost border border-gray-255 bg-[#FAF9F6] text-xs font-bold py-1.5 px-4 hover:bg-gray-100 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {searchLoading ? <RefreshCw size={12} className="animate-spin" /> : "Tìm kiếm"}
                  </button>
                  <button
                    type="button"
                    onClick={handleGetCurrentLocation}
                    className="btn btn-ghost border border-gray-255 bg-[#FAF9F6] text-xs font-bold py-1.5 px-4 hover:bg-gray-100 flex items-center justify-center gap-1.5 text-amber-800 cursor-pointer"
                    title="Lấy vị trí GPS hiện tại của trình duyệt"
                  >
                    <MapPin size={12} /> Lấy vị trí của tôi
                  </button>
                </div>
              </div>

              <div id="map-picker" className="h-72 w-full rounded-2xl border border-gray-250/70 shadow-sm relative z-10 my-3 overflow-hidden"></div>

              <button type="submit" className="btn btn-primary py-2.5 px-6 text-xs font-bold cursor-pointer">
                Lưu cấu hình vị trí GPS
              </button>
            </form>

            {/* Cấu hình ghi chú của quản lý */}
            <div className="border-t border-gray-100 pt-4 mt-4 space-y-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 text-[#7c4831]">
                <FileText size={16} className="text-[#7c4831]" /> Ghi chú của Quản lý dành cho Nhân viên
              </h3>
              <p className="text-[11px] text-gray-500 font-semibold">
                Ghi chú này sẽ được hiển thị ở phần Đăng ký ca làm việc của Nhân viên.
              </p>
              <form onSubmit={handleSaveManagerNote} className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Nội dung ghi chú:</label>
                  <textarea
                    value={managerNote}
                    onChange={e => setManagerNote(e.target.value)}
                    placeholder="Nhập ghi chú cho nhân viên ở đây..."
                    className="textarea w-full text-xs font-semibold bg-white border border-gray-200 rounded-xl p-3 h-24 focus:outline-none focus:border-[#7c4831]"
                    required
                  />
                </div>
                <button type="submit" className="btn btn-primary py-2.5 px-6 text-xs font-bold cursor-pointer">
                  Lưu Ghi Chú
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Tab 3: Biometrics */}
        {configActiveTab === "biometrics" && (
          <div className="card space-y-4 md:col-span-2 anim-fadeUp bg-white border border-gray-150">
            <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
              <Lock size={16} className="text-[#7c4831]" /> Bảo mật thiết bị (Biometrics)
            </h3>
            <div className="p-5 rounded-2xl bg-[#FAF9F6] border border-gray-100/60 space-y-3.5 text-xs font-bold shadow-xs flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div className="space-y-1">
                <span className="text-[#4B3621] text-xs font-bold block uppercase">Kích hoạt vân tay / Face ID trên thiết bị hiện tại</span>
                <span className="text-gray-400 font-semibold text-[10px] block normal-case leading-relaxed">
                  Đăng ký sinh trắc học thiết bị này cho tài khoản quản trị hiện tại ({currentUserPhone || "admin"}) để bỏ qua nhập mã PIN hoặc mật khẩu khi đăng nhập nhanh.
                </span>
              </div>
              <button
                type="button"
                onClick={handleRegisterBiometricDirectly}
                className="btn btn-primary py-2.5 px-6 text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <svg className="w-4.5 h-4.5 text-white animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 11c0 3.517-1.009 6.799-2.753 9.571m-3.44-2.04l.054-.09A13.916 13.916 0 009 11a5 5 0 00-10 0c0 .353.017.702.051 1.045l-.011-.05M12 11c0-3.517 1.009-6.799 2.753-9.571m3.44 2.04l-.054.09A13.916 13.916 0 0015 11a5 5 0 0010 0c0-.353-.017-.702-.051-1.045l.011.05M12 11V3" />
                </svg>
                <span>Kích hoạt Touch ID thiết bị này</span>
              </button>
            </div>
          </div>
        )}

        {configActiveTab === "pin" && (
          <div className="card space-y-4 max-w-md anim-fadeUp bg-white border border-gray-150 text-left">
            <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
              <Lock size={16} className="text-[#7c4831]" /> Thay đổi mã PIN cá nhân
            </h3>
            <p className="text-[11px] text-gray-500 font-medium font-sans">
              Đổi mã PIN gồm 6 số của tài khoản quản trị hiện tại ({currentUserPhone || "admin"}) để phục vụ xác thực bảo mật.
            </p>
            <form onSubmit={handleChangePin} className="space-y-3">
              <div className="space-y-1">
                <label className="text-[9px] text-[#7c4831] font-bold uppercase tracking-wider block">Mã PIN cũ *</label>
                <input
                  type="password"
                  maxLength={6}
                  required
                  placeholder="Nhập 6 số PIN cũ"
                  value={oldPin}
                  onChange={e => setOldPin(e.target.value)}
                  className="input w-full text-xs font-semibold bg-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[9px] text-[#7c4831] font-bold uppercase tracking-wider block">Mã PIN mới *</label>
                <input
                  type="password"
                  maxLength={6}
                  required
                  placeholder="Nhập 6 số PIN mới"
                  value={newPin}
                  onChange={e => setNewPin(e.target.value)}
                  className="input w-full text-xs font-semibold bg-white"
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary py-2.5 px-6 text-xs font-bold mt-1 cursor-pointer"
              >
                Cập nhật mã PIN
              </button>
            </form>
          </div>
        )}
      </div>
    );
  };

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



  // === QR LOOKUP ===
  const handleQrLookup = async () => {
    if (!qrInput.trim()) {
      setQrError("Vui lòng nhập mã QR hoặc số điện thoại khách hàng!");
      return;
    }
    setQrLoading(true);
    setQrError("");
    setQrSuccess("");
    setQrLookupResult(null);

    // Try decoding the raw text as JSON or use as phone
    let qrData = qrInput.trim();
    try {
      // If it looks like URL-encoded JSON, decode it
      const decoded = decodeURIComponent(qrData);
      JSON.parse(decoded); // validate JSON
      qrData = decoded;
    } catch {
      // Not JSON, could be phone number - wrap as JSON
      if (/^[0-9]{10,11}$/.test(qrData)) {
        qrData = JSON.stringify({ phone: qrData });
      }
    }

    try {
      const response = await fetch(`${getApiBaseUrl()}/api/customers/lookup-qr`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          qrData,
          locationId: activeLocation?.id || "govap-branch"
        })
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        // Fallback to local context search
        const localCustomer = customers?.find((c: any) =>
          c.phone === qrInput.trim() || c.id === qrInput.trim()
        );
        if (localCustomer) {
          setQrLookupResult({
            Id: localCustomer.id || `cust-${localCustomer.phone}`,
            PhoneNumber: localCustomer.phone,
            FullName: localCustomer.name,
            Points: localCustomer.points
          });
        } else {
          setQrError(errData.message || "Không tìm thấy khách hàng!");
        }
      } else {
        const data = await response.json();
        setQrLookupResult(data.customer);
      }
    } catch {
      // Fallback to local context if API down
      const localCustomer = customers?.find((c: any) =>
        c.phone === qrInput.trim() || c.id === qrInput.trim()
      );
      if (localCustomer) {
        setQrLookupResult({
          Id: localCustomer.id || `cust-${localCustomer.phone}`,
          PhoneNumber: localCustomer.phone,
          FullName: localCustomer.name,
          Points: localCustomer.points
        });
      } else {
        setQrError("Lỗi kết nối API. Không tìm thấy khách hàng trong dữ liệu cục bộ.");
      }
    }
    setQrLoading(false);
  };

  // === ADD POINTS VIA API ===
  const handleQrAddPoints = async () => {
    if (!qrLookupResult || !qrBillAmt) return;
    const billAmount = parseInt(qrBillAmt);
    if (isNaN(billAmount) || billAmount <= 0) {
      setQrError("Số tiền hóa đơn không hợp lệ!");
      return;
    }
    setQrLoading(true);
    setQrError("");
    setQrSuccess("");

    try {
      const response = await fetch(`${getApiBaseUrl()}/api/customers/add-points`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: qrLookupResult.Id,
          billAmount,
          locationId: activeLocation?.id || "govap-branch",
          staffId: "admin"
        })
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        // Fallback local
        const localResult = addPointsToCustomer(qrLookupResult.PhoneNumber, billAmount, "Admin");
        if (localResult?.success) {
          setQrSuccess(`Tích điểm thành công (cục bộ)! +${localResult.pointsAdded} điểm từ hóa đơn ${billAmount.toLocaleString("vi-VN")}đ.`);
          setQrLookupResult({ ...qrLookupResult, Points: (qrLookupResult.Points || 0) + localResult.pointsAdded });
        } else {
          setQrError(errData.message || "Không thể tích điểm!");
        }
      } else {
        const data = await response.json();
        setQrSuccess(data.message);
        setQrLookupResult({ ...qrLookupResult, Points: data.totalPoints });
        // Also sync to local context
        if (addPointsToCustomer) {
          addPointsToCustomer(qrLookupResult.PhoneNumber, billAmount, "Admin");
        }
      }
    } catch {
      // Fallback local
      const localResult = addPointsToCustomer(qrLookupResult.PhoneNumber, billAmount, "Admin");
      if (localResult?.success) {
        setQrSuccess(`Tích điểm thành công! +${localResult.pointsAdded} điểm.`);
        setQrLookupResult({ ...qrLookupResult, Points: (qrLookupResult.Points || 0) + localResult.pointsAdded });
      } else {
        setQrError("Lỗi kết nối và không thể tích điểm cục bộ.");
      }
    }
    setQrLoading(false);
    setQrBillAmt("");
  };

  // === QR SCANNER VIEW ===
  const ScanQrView = () => (
    <div className="space-y-6 anim-fadeUp text-[#4B3621]">
      <div className="border-b border-gray-200/50 pb-4">
        <h2 className="text-2xl font-black uppercase tracking-tight text-[#7c4831]">Quét QR & Khách Hàng</h2>
        <p className="text-xs font-bold text-[#7c4831]/60 uppercase mt-0.5">Quét mã QR, quản lý điểm loyalty và danh sách khách hàng</p>
      </div>

      {/* Sub-tabs */}
      <div className="flex gap-2 flex-wrap">
        {[
          { key: "scan" as const, label: "Quét QR Tích Điểm", icon: ScanLine },
          { key: "loyalty" as const, label: "Điểm Loyalty & Menu", icon: Gift },
          { key: "customers" as const, label: "Khách Hàng", icon: Users },
        ].map(t => (
          <button
            key={t.key}
            onClick={() => setQrActiveTab(t.key)}
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${qrActiveTab === t.key
              ? "bg-[#7c4831] text-white shadow-sm"
              : "bg-[#FAF9F6] text-[#4B3621] border border-gray-150 hover:border-[#7c4831]/30"
              }`}
          >
            <t.icon size={13} />
            {t.label}
          </button>
        ))}
      </div>

      {qrActiveTab === "scan" && (<>

        {/* QR Input Card */}
        <div className="card space-y-5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
            <ScanLine size={16} className="text-[#7c4831]" /> Nhập Mã QR / Số Điện Thoại
          </h3>

          <div className="space-y-3">
            <div className="relative">
              <input
                type="text"
                placeholder='Dán nội dung QR hoặc nhập SĐT khách hàng (VD: 0987654321)'
                value={qrInput}
                onChange={e => setQrInput(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") handleQrLookup(); }}
                className="input w-full text-sm font-semibold pr-24"
                id="qr-input-field"
              />
              <button
                onClick={handleQrLookup}
                disabled={qrLoading}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 btn btn-primary py-1.5 px-4 text-[10px] font-bold uppercase tracking-wider"
                id="qr-lookup-btn"
              >
                {qrLoading ? <RefreshCw size={12} className="animate-spin" /> : <><Search size={12} /> Tra cứu</>}
              </button>
            </div>

            <p className="text-[10px] text-gray-400 font-semibold">
              Hỗ trợ nhận dạng: JSON QR {`{"id":"...","phone":"..."}`}, SĐT trực tiếp, hoặc ID khách hàng.
            </p>
          </div>

          {/* Error/Success Messages */}
          {qrError && (
            <div className="p-3 bg-[#FADCD5] border border-red-200 rounded-xl text-[#7A2F1E] text-xs font-bold flex items-center gap-2 anim-fadeUp">
              <AlertTriangle size={14} /> {qrError}
            </div>
          )}
          {qrSuccess && (
            <div className="p-3 bg-[#D3ECE1] border border-emerald-200 rounded-xl text-[#1B523A] text-xs font-bold flex items-center gap-2 anim-fadeUp">
              <CheckCircle size={14} /> {qrSuccess}
            </div>
          )}
        </div>

        {/* Customer Info Card (Shown after lookup) */}
        {qrLookupResult && (
          <div className="card space-y-5 border-2 border-[#7c4831]/15 anim-fadeUp">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-sm font-extrabold uppercase tracking-wider flex items-center gap-2 text-[#7c4831]">
                <UserCheck size={16} className="text-emerald-600" /> Thông Tin Khách Hàng
              </h3>
              <button
                onClick={() => { setQrLookupResult(null); setQrInput(""); setQrBillAmt(""); setQrError(""); setQrSuccess(""); }}
                className="text-[10px] text-gray-400 hover:text-[#7c4831] font-bold uppercase tracking-wider cursor-pointer"
              >
                Đóng
              </button>
            </div>

            {/* Customer Profile Strip */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-[#FAF9F6] to-[#F5EDE4] border border-[#7c4831]/10 flex items-center gap-4 shadow-xs">
              <div className="w-14 h-14 rounded-2xl bg-[#7c4831] flex items-center justify-center text-white font-extrabold text-lg shadow-sm shrink-0">
                {getInitials(qrLookupResult.FullName)}
              </div>
              <div className="flex-grow min-w-0">
                <h4 className="font-extrabold text-base text-[#4B3621] uppercase tracking-tight truncate">{qrLookupResult.FullName}</h4>
                <div className="flex items-center gap-3 mt-1">
                  <span className="text-xs  font-bold text-[#7c4831]/70">{qrLookupResult.PhoneNumber}</span>
                  <span className="pill bg-[#E0F2FE] text-[#075985]  font-extrabold border border-sky-100 text-[10px]">{qrLookupResult.Points} điểm</span>
                </div>
                <p className="text-[9px] font-bold text-gray-400 mt-1 uppercase tracking-wider">ID: {qrLookupResult.Id?.substring(0, 12)}...</p>
              </div>
              {/* QR Code Preview */}
              <div className="shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=64x64&color=7c4831&data=${encodeURIComponent(JSON.stringify({ id: qrLookupResult.Id, phone: qrLookupResult.PhoneNumber }))}`}
                  alt="QR"
                  className="w-16 h-16 rounded-lg border border-gray-100 shadow-xs"
                />
              </div>
            </div>

            {/* Bill Amount Input & Add Points */}
            <div className="space-y-3">
              <label className="text-[10px] font-black uppercase text-[#7c4831] tracking-wider block">Nhập số tiền hóa đơn để tích điểm:</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 relative">
                  <input
                    type="number"
                    placeholder="Ví dụ: 150000"
                    value={qrBillAmt}
                    onChange={e => setQrBillAmt(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter") handleQrAddPoints(); }}
                    className="input w-full text-sm font-semibold "
                    id="qr-bill-input"
                  />
                  {qrBillAmt && parseInt(qrBillAmt) > 0 && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                      +{Math.floor(parseInt(qrBillAmt) / 50000)} điểm
                    </span>
                  )}
                </div>
                <button
                  onClick={handleQrAddPoints}
                  disabled={qrLoading || !qrBillAmt}
                  className="btn btn-primary py-3 text-xs font-bold flex items-center justify-center gap-1.5"
                  id="qr-add-points-btn"
                >
                  {qrLoading ? (
                    <RefreshCw size={13} className="animate-spin" />
                  ) : (
                    <><Gift size={14} /> Tích Điểm</>
                  )}
                </button>
              </div>
              <p className="text-[9px] text-gray-400 font-semibold">
                Quy cách: Mỗi 50,000 VNĐ = 1 điểm tích lũy. Đủ 10 điểm = tự động nhận Voucher 55K.
              </p>
            </div>

            {/* Quick Amount Buttons */}
            <div className="flex flex-wrap gap-2 pt-1">
              <span className="text-[9px] font-bold text-gray-400 uppercase tracking-wider self-center mr-1">Nhanh:</span>
              {[50000, 100000, 150000, 200000, 300000, 500000].map(amt => (
                <button
                  key={amt}
                  onClick={() => setQrBillAmt(String(amt))}
                  className={`py-1.5 px-3 rounded-xl text-[10px] font-bold border transition-all cursor-pointer ${qrBillAmt === String(amt)
                    ? "bg-[#7c4831] text-white border-[#7c4831] shadow-sm"
                    : "bg-[#FAF9F6] text-[#4B3621] border-gray-150 hover:border-[#7c4831]/30"
                    }`}
                >
                  {amt.toLocaleString("vi-VN")}đ
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Recent Scan History from Logs */}
        <div className="card space-y-4">
          <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
            <Clock size={14} className="text-[#7c4831]" /> Lịch Sử Quét QR Gần Đây
          </h3>
          <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
            {(logs || []).filter((l: any) => l.action?.includes("Tích điểm") || l.action?.includes("Quét mã")).slice(0, 10).map((l: any) => (
              <div key={l.id} className="p-3 rounded-xl bg-[#FAF9F6] border border-gray-100 text-xs flex gap-3 items-start transition-all hover:bg-white hover:border-gray-200">
                <div className={`w-7 h-7 rounded-full border flex items-center justify-center shrink-0 font-bold text-[9px] ${getAvatarBg(l.staffName)}`}>
                  {getInitials(l.staffName)}
                </div>
                <div className="flex-grow font-semibold">
                  <span className="text-[#4B3621]/90 leading-relaxed text-xs">{l.description}</span>
                  <p className="text-[#7c4831]/60 mt-1 text-[9px] font-medium">{l.staffName} • {l.time}</p>
                </div>
                <span className="pill bg-[#D3ECE1] text-[#1B523A] text-[8px] font-semibold shrink-0 border border-emerald-200">+ĐIỂM</span>
              </div>
            ))}
            {(logs || []).filter((l: any) => l.action?.includes("Tích điểm") || l.action?.includes("Quét mã")).length === 0 && (
              <p className="text-xs text-gray-400 italic py-6 text-center">Chưa có bản ghi quét QR tích điểm nào.</p>
            )}
          </div>
        </div>
      </>)}

      {qrActiveTab === "loyalty" && (
        <>
          {/* Edit Points */}
          <div className="card space-y-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
              <Edit3 size={16} className="text-[#7c4831]" /> Sửa điểm khách hàng thủ công
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <input type="tel" placeholder="Số điện thoại khách *" value={editPhone} onChange={e => setEditPhone(e.target.value)} className="input text-sm font-semibold" id="edit-phone" />
              <input type="number" placeholder="Số điểm mới *" value={editPts} onChange={e => setEditPts(e.target.value)} className="input text-sm font-semibold" id="edit-pts" />
              <button onClick={() => { if (!editPhone || !editPts) return; adjustPointsManually(editPhone.trim(), parseInt(editPts)); alert("Cập nhật số điểm thành công!"); setEditPhone(""); setEditPts(""); }}
                className="btn btn-primary py-2.5 text-xs" id="edit-pts-btn">Cập Nhật Ngay</button>
            </div>
          </div>

          {/* Menu Upload */}
          <div className="card space-y-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
              <ImagePlus size={16} className="text-[#7c4831]" /> Cấu Hình Hình Ảnh Thực Đơn
            </h3>

            {/* Responsive grid for multi menu images */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 max-w-2xl">
              {menuImages && menuImages.map((img: any) => (
                <div key={img.id} className="relative group border border-gray-100 rounded-2xl overflow-hidden shadow-xs bg-gray-50 flex flex-col">
                  <div className="relative aspect-square w-full overflow-hidden bg-white">
                    <img src={img.url} alt="Menu thumbnail" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm("Bạn có chắc chắn muốn xóa hình ảnh thực đơn này?")) {
                          const updated = menuImages.filter((item: any) => item.id !== img.id);
                          updateMenuImages(updated);
                        }
                      }}
                      className="absolute top-2 right-2 p-1.5 bg-red-500 hover:bg-red-600 text-white rounded-lg opacity-90 transition-all hover:scale-105"
                      title="Xóa ảnh"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                  <div className="p-2.5 flex items-center gap-2 border-t border-gray-100 bg-white">
                    <input
                      type="checkbox"
                      checked={img.active}
                      onChange={(e) => {
                        const updated = menuImages.map((item: any) =>
                          item.id === img.id ? { ...item, active: e.target.checked } : item
                        );
                        updateMenuImages(updated);
                      }}
                      className="w-4 h-4 rounded-sm border-gray-300 text-[#7c4831] focus:ring-[#7c4831]"
                      id={`check-qr-${img.id}`}
                    />
                    <label htmlFor={`check-qr-${img.id}`} className="text-xs font-bold text-gray-700 cursor-pointer select-none">
                      Hoạt động
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-2 pt-2 max-w-lg">
              <label className="text-xs font-bold text-gray-500 uppercase">Tải các tệp hình ảnh thực đơn lên trực tiếp (Chọn nhiều ảnh):</label>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={e => {
                  const files = e.target.files;
                  if (files && files.length > 0) {
                    const promises = Array.from(files).map(file => {
                      return new Promise<string>((resolve) => {
                        const reader = new FileReader();
                        reader.onloadend = () => {
                          if (typeof reader.result === "string") {
                            resolve(reader.result);
                          }
                        };
                        reader.readAsDataURL(file);
                      });
                    });
                    Promise.all(promises).then(urls => {
                      const newItems = urls.map((url, idx) => ({
                        id: `menu-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 4)}`,
                        url,
                        active: true
                      }));
                      updateMenuImages([...(menuImages || []), ...newItems]);
                      alert("Tải lên các hình ảnh thực đơn thành công!");
                    });
                  }
                }}
                className="input w-full text-xs font-semibold cursor-pointer"
                id="menu-file-qr"
              />
            </div>
          </div>
        </>
      )}

      {qrActiveTab === "customers" && (
        <div className="card space-y-4">
          <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3 text-[#7c4831]">
            <Users size={16} className="text-[#7c4831]" /> Danh Sách Khách Hàng Đăng Ký ({customers?.length || 0})
          </h3>
          <div className="space-y-3">
            {(customers || []).map((c: any) => (
              <div key={c.phone} className="p-3.5 rounded-2xl bg-[#FAF9F6] border border-gray-100 text-sm flex justify-between items-center shadow-xs transition-all hover:bg-white">
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center font-extrabold text-[10px] shadow-xs border ${getAvatarBg(c.name)}`}>
                    {getInitials(c.name)}
                  </div>
                  <div>
                    <p className="font-extrabold text-sm text-[#4B3621] uppercase tracking-tight">{c.name}</p>
                    <p className="text-[10px] font-bold text-gray-400 mt-0.5">{c.phone} • {c.email}</p>
                  </div>
                </div>
                <span className="pill bg-[#E0F2FE] text-[#075985]  font-extrabold border border-sky-100">{c.points}đ</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const renderPage = () => {
    if (locked) return (
      <div className="flex flex-col items-center justify-center h-full text-center space-y-5 anim-fadeUp py-16">
        <div className="w-16 h-16 rounded-full bg-[#FADCD5] flex items-center justify-center shadow-sm border border-red-200">
          <Settings size={26} className="text-[#7A2F1E]" />
        </div>
        <h3 className="text-xl font-extrabold uppercase text-[#4B3621] tracking-tight">Vận Hành Bị Khóa</h3>
        <p className="text-xs text-[#4B3621]/70 max-w-sm font-semibold leading-relaxed">
          Thương hiệu hiện đang bị khóa tạm ngưng vận hành do thuê bao gói SaaS quá hạn thanh toán. Vui lòng liên hệ nhà quản trị tối cao.
        </p>
        <button onClick={handleLogout} className="btn btn-ghost py-3 px-6 text-xs flex items-center gap-2 shadow-xs"><LogOut size={14} /> Đăng xuất tài khoản</button>
      </div>
    );
    switch (page) {
      case "scanqr": return ScanQrView();
      case "staff": {
        const filteredStaff = staffList.filter((s: any) => s.roleId === 3);
        return (
          <div className="space-y-5 anim-fadeUp text-[#4B3621]">
            <div className="border-b border-gray-200/50 pb-3">
              <h2 className="text-xl font-bold uppercase tracking-tight text-[#7c4831]">Quản Lý Nhân Sự</h2>
              <p className="text-[10px] font-bold text-[#7c4831]/60 uppercase mt-0.5">Thêm mới và xem danh sách nhân sự của chi nhánh</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Add Staff Form */}
              <div className="card p-4 space-y-3 h-fit border border-gray-100">
                <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 border-b border-gray-100 pb-2 text-[#7c4831]">
                  <Plus size={14} className="text-[#7c4831]" /> Thêm Nhân Viên Mới
                </h3>
                <form onSubmit={handleRegisterStaff} className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-[9px] font-bold text-[#7c4831] uppercase tracking-wider block">Họ và Tên *</label>
                    <input
                      type="text"
                      placeholder="Ví dụ: Nguyễn Văn A"
                      required
                      value={newStaffName}
                      onChange={e => setNewStaffName(e.target.value)}
                      className="input w-full py-1.5 px-3 text-xs font-semibold bg-white"
                      id="new-staff-name"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9px] font-bold text-[#7c4831] uppercase tracking-wider block">Số Điện Thoại *</label>
                    <input
                      type="tel"
                      placeholder="Ví dụ: 0912345678"
                      required
                      value={newStaffPhone}
                      onChange={e => setNewStaffPhone(e.target.value)}
                      className="input w-full py-1.5 px-3 text-xs font-semibold bg-white"
                      id="new-staff-phone"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9px] font-bold text-[#7c4831] uppercase tracking-wider block">Vai Trò / Quyền Hạn</label>
                    <div className="input w-full py-1.5 px-3 text-xs font-semibold bg-gray-50/50 border border-gray-150 rounded-xl text-gray-500 select-none">
                      Nhân viên (Staff)
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9px] font-bold text-[#7c4831] uppercase tracking-wider block">Lương theo giờ (VNĐ/giờ) *</label>
                    <input
                      type="number"
                      placeholder="Ví dụ: 25000"
                      required
                      value={newStaffWage}
                      onChange={e => setNewStaffWage(e.target.value)}
                      className="input w-full py-1.5 px-3 text-xs font-semibold bg-white"
                      id="new-staff-wage"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9px] font-bold text-[#7c4831] uppercase tracking-wider block">Kỹ năng làm việc</label>
                    <div className="flex flex-wrap gap-1.5 p-2 bg-[#FAF9F6] border border-gray-150 rounded-xl max-h-[100px] overflow-y-auto">
                      {skillsList.map((sk: any) => {
                        const isChecked = selectedNewStaffSkills.includes(sk.id);
                        return (
                          <label key={sk.id} className="flex items-center gap-1.5 bg-white border border-gray-150 px-2 py-1 rounded-lg text-[10px] font-bold uppercase cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => {
                                if (isChecked) {
                                  setSelectedNewStaffSkills(selectedNewStaffSkills.filter(id => id !== sk.id));
                                } else {
                                  setSelectedNewStaffSkills([...selectedNewStaffSkills, sk.id]);
                                }
                              }}
                              className="rounded text-[#7c4831] focus:ring-[#7c4831] w-3 h-3 cursor-pointer"
                            />
                            <span>{sk.name}</span>
                          </label>
                        );
                      })}
                    </div>
                    <div className="flex gap-1.5 mt-1.5">
                      <input
                        type="text"
                        placeholder="Thêm kỹ năng..."
                        value={newSkillInput}
                        onChange={e => setNewSkillInput(e.target.value)}
                        className="input flex-grow py-1 px-2 text-[10px] font-semibold bg-white"
                      />
                      <button
                        type="button"
                        onClick={handleCreateSkillInline}
                        className="px-2.5 py-1 bg-[#7c4831] hover:bg-[#7c4831]/90 text-white rounded-lg text-[10px] font-bold shrink-0 cursor-pointer"
                      >
                        + Thêm
                      </button>
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={staffLoading}
                    className="btn btn-primary py-2.5 text-xs w-full mt-1 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {staffLoading ? <RefreshCw size={12} className="animate-spin" /> : <><Plus size={13} /> Đăng Ký Nhân Sự</>}
                  </button>
                </form>
              </div>

              {/* Staff List */}
              <div className="lg:col-span-2 card p-4 space-y-3 border border-gray-100 bg-white">
                <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 border-b border-gray-100 pb-2 text-[#7c4831]">
                  <Users size={14} className="text-[#7c4831]" /> Danh Sách Nhân Viên ({filteredStaff.length})
                </h3>
                {filteredStaff.length === 0 ? (
                  <div className="text-center py-6">
                    <p className="text-[11px] text-gray-400 italic">Chưa có nhân viên nào được tải hoặc chưa được tạo.</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
                    {filteredStaff.map((staff: any) => {
                      const isEditing = editingStaffId === staff.id;
                      if (isEditing) {
                        return (
                          <div key={staff.id} className="p-3 rounded-xl bg-white border border-[#7c4831]/40 space-y-3.5 shadow-sm">
                            <div className="space-y-2">
                              <div>
                                <label className="text-[9px] font-black uppercase text-[#7c4831] block">Họ và tên</label>
                                <input
                                  type="text"
                                  value={editStaffName}
                                  onChange={e => setEditStaffName(e.target.value)}
                                  className="input w-full text-xs font-semibold py-1 px-2.5 mt-0.5 bg-white"
                                />
                              </div>
                              <div>
                                <label className="text-[9px] font-black uppercase text-[#7c4831] block">Số điện thoại</label>
                                <input
                                  type="text"
                                  value={editStaffPhone}
                                  onChange={e => setEditStaffPhone(e.target.value)}
                                  className="input w-full text-xs font-semibold py-1 px-2.5 mt-0.5 bg-white"
                                />
                              </div>
                              <div>
                                <label className="text-[9px] font-black uppercase text-[#7c4831] block">Lương/giờ</label>
                                <input
                                  type="number"
                                  value={editStaffWage}
                                  onChange={e => setEditStaffWage(e.target.value)}
                                  className="input w-full text-xs font-semibold py-1 px-2.5 mt-0.5 bg-white"
                                />
                                {Number(editStaffWage) !== Number(staff.hourlyWage || 25000) && (
                                  <div className="mt-1.5 p-2 rounded-xl bg-amber-50/80 border border-amber-200/80 space-y-1">
                                    <label className="text-[9px] font-black uppercase text-amber-900 block">
                                      Áp dụng mức lương mới từ ngày:
                                    </label>
                                    <input
                                      type="date"
                                      value={editStaffWageEffectiveDate}
                                      onChange={e => setEditStaffWageEffectiveDate(e.target.value)}
                                      className="input w-full text-[11px] font-bold py-1 px-2 bg-white border-amber-200"
                                    />
                                    <p className="text-[9px] text-amber-800 leading-snug">
                                      * Các ca trước ngày này vẫn giữ lương cũ ({(staff.hourlyWage || 25000).toLocaleString("vi-VN")}đ/h); từ ngày này áp dụng mức mới cho tới lần cập nhật tiếp theo.
                                    </p>
                                  </div>
                                )}
                              </div>
                              <div>
                                <label className="text-[9px] font-black uppercase text-[#7c4831] block">Kỹ năng làm việc</label>
                                <div className="flex flex-wrap gap-1.5 p-2 bg-[#FAF9F6] border border-gray-150 rounded-xl max-h-[100px] overflow-y-auto mt-0.5">
                                  {skillsList.map((sk: any) => {
                                    const isChecked = selectedEditStaffSkills.includes(sk.id);
                                    return (
                                      <label key={sk.id} className="flex items-center gap-1.5 bg-white border border-gray-150 px-2 py-1 rounded-lg text-[10px] font-bold uppercase cursor-pointer select-none">
                                        <input
                                          type="checkbox"
                                          checked={isChecked}
                                          onChange={() => {
                                            if (isChecked) {
                                              setSelectedEditStaffSkills(selectedEditStaffSkills.filter(id => id !== sk.id));
                                            } else {
                                              setSelectedEditStaffSkills([...selectedEditStaffSkills, sk.id]);
                                            }
                                          }}
                                          className="rounded text-[#7c4831] focus:ring-[#7c4831] w-3 h-3 cursor-pointer"
                                        />
                                        <span>{sk.name}</span>
                                      </label>
                                    );
                                  })}
                                </div>
                                <div className="flex gap-1.5 mt-1.5">
                                  <input
                                    type="text"
                                    placeholder="Thêm kỹ năng..."
                                    value={newSkillInput}
                                    onChange={e => setNewSkillInput(e.target.value)}
                                    className="input flex-grow py-1 px-2 text-[10px] font-semibold bg-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={handleCreateSkillInline}
                                    className="px-2.5 py-1 bg-[#7c4831] hover:bg-[#7c4831]/90 text-white rounded-lg text-[10px] font-bold shrink-0 cursor-pointer"
                                  >
                                    + Thêm
                                  </button>
                                </div>
                              </div>
                              <div className="p-2.5 rounded-xl bg-[#FAF9F6] border border-gray-150 space-y-2">
                                <label className="text-[9px] font-black uppercase text-[#7c4831] block">Đặt lại mã PIN (tùy chọn)</label>
                                <input
                                  type="password"
                                  inputMode="numeric"
                                  maxLength={6}
                                  disabled={editStaffResetPin}
                                  placeholder="Nhập 6 số PIN mới (để trống nếu giữ nguyên)"
                                  value={editStaffNewPin}
                                  onChange={e => setEditStaffNewPin(e.target.value.replace(/\D/g, ""))}
                                  className="input w-full text-xs font-mono font-semibold py-1 px-2.5 bg-white disabled:opacity-50"
                                />
                                <label className="flex items-center gap-1.5 text-[10px] font-bold text-[#4B3621] cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={editStaffResetPin}
                                    onChange={e => {
                                      setEditStaffResetPin(e.target.checked);
                                      if (e.target.checked) setEditStaffNewPin("");
                                    }}
                                    className="rounded text-[#7c4831] focus:ring-[#7c4831] w-3.5 h-3.5 cursor-pointer"
                                  />
                                  <span>Xóa mã PIN hiện tại (nhân viên tự tạo PIN mới khi đăng nhập)</span>
                                </label>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2 pt-1 justify-between items-center">
                              <button
                                type="button"
                                onClick={() => handleSetResigned(staff.id)}
                                className="btn btn-danger py-1 px-2.5 text-[10px] font-bold shadow-xs mr-auto cursor-pointer"
                              >
                                Cho nghỉ việc
                              </button>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingStaffId(null);
                                    setEditStaffNewPin("");
                                    setEditStaffResetPin(false);
                                  }}
                                  className="btn btn-ghost py-1 px-2.5 text-[10px] font-bold border border-gray-200 cursor-pointer"
                                >
                                  Hủy
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateStaff(staff.id)}
                                  className="btn btn-primary py-1 px-3 text-[10px] font-bold cursor-pointer"
                                >
                                  Lưu
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={staff.phoneNumber || staff.id}
                          className="p-2.5 rounded-xl bg-[#FAF9F6] border border-gray-100 flex justify-between items-center transition-all hover:bg-white hover:border-gray-200"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className={`w-7 h-7 rounded-full flex items-center justify-center font-extrabold text-[9px] border ${getAvatarBg(staff.fullName || "")}`}>
                              {getInitials(staff.fullName || "")}
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="font-extrabold text-xs text-[#4B3621] uppercase tracking-tight">{staff.fullName}</p>
                                {staff.skills && staff.skills.map((sk: any) => (
                                  <span key={sk.id} className="px-1 py-0.5 bg-[#7c4831]/10 text-[#7c4831] text-[8px] rounded font-extrabold uppercase leading-none">{sk.name}</span>
                                ))}
                              </div>
                              <p className="text-[10px] font-semibold text-gray-400 mt-0.5">
                                {staff.phoneNumber || staff.phone} • <span className="text-emerald-700 font-bold">{staff.hourlyWage ? staff.hourlyWage.toLocaleString("vi-VN") : "0"}đ/giờ</span>
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStaffId(staff.id);
                                setEditStaffName(staff.fullName || "");
                                setEditStaffPhone(staff.phoneNumber || staff.phone || "");
                                setEditStaffWage(String(staff.hourlyWage || 25000));
                                setEditStaffWageEffectiveDate(getVnTodayStr());
                                setEditStaffNewPin("");
                                setEditStaffResetPin(false);
                                setSelectedEditStaffSkills(staff.skills ? staff.skills.map((sk: any) => sk.id) : []);
                              }}
                              className="btn btn-ghost py-1 px-2 text-[10px] font-bold border border-gray-250 hover:bg-gray-100 cursor-pointer"
                            >
                              Sửa
                            </button>
                            <span className="pill bg-amber-50 text-amber-700 border-amber-100 font-black text-[8px] border">
                              STAFF
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Staff Profile Edit Permissions Config */}
            <div className="card p-4 space-y-3 border border-gray-100 bg-white">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-gray-100 pb-3">
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 text-[#7c4831]">
                    <Settings size={14} className="text-[#7c4831]" /> Quyền Nhân Sự Tự Sửa Trên Profile
                  </h3>
                  <p className="text-[11px] sm:text-[10px] font-semibold text-gray-400 mt-0.5">
                    Chọn những thông tin nhân viên chi nhánh được phép tự chỉnh sửa tại mục Hồ sơ cá nhân
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingProfilePerms}
                  onClick={handleSaveStaffProfilePerms}
                  className="btn btn-primary w-full sm:w-auto py-2.5 sm:py-1.5 px-4 text-xs sm:text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                >
                  {savingProfilePerms ? <RefreshCw size={13} className="animate-spin" /> : "Lưu phân quyền"}
                </button>
              </div>
              {profilePermsSavedMsg && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-[11px] font-bold flex items-center gap-1.5">
                  <CheckCircle size={14} /> {profilePermsSavedMsg}
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 sm:gap-3">
                <label className="flex items-center sm:items-start gap-3 p-3.5 sm:p-3 rounded-xl bg-[#FAF9F6] border border-gray-150 hover:border-[#7c4831]/40 active:bg-amber-50/40 cursor-pointer select-none transition-all">
                  <input
                    type="checkbox"
                    checked={staffProfileEditPerms.fullName}
                    onChange={e => setStaffProfileEditPerms(prev => ({ ...prev, fullName: e.target.checked }))}
                    className="sm:mt-0.5 rounded text-[#7c4831] focus:ring-[#7c4831] w-5 h-5 sm:w-4 sm:h-4 shrink-0 cursor-pointer"
                  />
                  <div>
                    <p className="text-xs font-extrabold text-[#4B3621]">Họ và tên</p>
                    <p className="text-[11px] sm:text-[10px] text-gray-500 font-medium mt-0.5">Cho phép nhân viên tự cập nhật họ tên hiển thị</p>
                  </div>
                </label>
                <label className="flex items-center sm:items-start gap-3 p-3.5 sm:p-3 rounded-xl bg-[#FAF9F6] border border-gray-150 hover:border-[#7c4831]/40 active:bg-amber-50/40 cursor-pointer select-none transition-all">
                  <input
                    type="checkbox"
                    checked={staffProfileEditPerms.phoneNumber}
                    onChange={e => setStaffProfileEditPerms(prev => ({ ...prev, phoneNumber: e.target.checked }))}
                    className="sm:mt-0.5 rounded text-[#7c4831] focus:ring-[#7c4831] w-5 h-5 sm:w-4 sm:h-4 shrink-0 cursor-pointer"
                  />
                  <div>
                    <p className="text-xs font-extrabold text-[#4B3621]">Số điện thoại</p>
                    <p className="text-[11px] sm:text-[10px] text-gray-500 font-medium mt-0.5">Cho phép nhân viên tự đổi SĐT đăng nhập (không trùng trong chi nhánh)</p>
                  </div>
                </label>
                <label className="flex items-center sm:items-start gap-3 p-3.5 sm:p-3 rounded-xl bg-[#FAF9F6] border border-gray-150 hover:border-[#7c4831]/40 active:bg-amber-50/40 cursor-pointer select-none transition-all">
                  <input
                    type="checkbox"
                    checked={staffProfileEditPerms.pin}
                    onChange={e => setStaffProfileEditPerms(prev => ({ ...prev, pin: e.target.checked }))}
                    className="sm:mt-0.5 rounded text-[#7c4831] focus:ring-[#7c4831] w-5 h-5 sm:w-4 sm:h-4 shrink-0 cursor-pointer"
                  />
                  <div>
                    <p className="text-xs font-extrabold text-[#4B3621]">Thay đổi mã PIN cá nhân</p>
                    <p className="text-[11px] sm:text-[10px] text-gray-500 font-medium mt-0.5">Cho phép nhân viên tự đổi mã PIN 6 số trên trang Hồ sơ</p>
                  </div>
                </label>
              </div>
            </div>
          </div>
        );
      }
      case "promos": return PromosView();
      case "adjustments": return AdjustmentsView();
      case "schedule": return SchedView();
      case "payroll": return AdjustmentsView();
      case "requests": return ReqsView();
      case "loyalty": return ScanQrView();
      case "feedback": return FeedbackView();
      case "config": return ConfigView();
      default: return DashView();
    }
  };

  if (isAuthChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] text-[#7c4831]">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw size={24} className="animate-spin" />
          <span className="text-xs font-extrabold uppercase tracking-wider">Đang xác thực quyền quản trị...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen  text-[#4B3621] relative overflow-hidden font-sans">
      {/* Toast Alert */}
      {/* Notifications Panel */}
      {showNotification && (
        <div className="fixed top-5 right-5 z-99 bg-white border border-gray-150 p-4 rounded-3xl shadow-xl max-w-sm w-full anim-fadeUp flex flex-col gap-3 max-h-[80vh]">
          <div className="flex justify-between items-center border-b border-gray-100 pb-2">
            <span className="font-extrabold text-xs uppercase tracking-tight text-[#7c4831] flex items-center gap-1.5">
              <Bell size={15} /> Thông báo hệ thống ({(notifications?.filter((n: any) => !n.isRead).length || 0)})
            </span>
            <button onClick={() => setShowNotification(false)} className="text-gray-400 hover:text-gray-600"><X size={14} /></button>
          </div>

          {pushPermission !== 'granted' && (
            <button
              type="button"
              onClick={async () => {
                const activeStaff = JSON.parse(localStorage.getItem("moods_active_staff") || "{}");
                if (activeStaff.id) {
                  await subscribeUserToPush?.(activeStaff.id);
                  if (typeof window !== "undefined" && "Notification" in window) {
                    setPushPermission(Notification.permission);
                  }
                }
              }}
              className="btn btn-primary w-full py-2 flex items-center justify-center gap-1 text-[10px] font-black uppercase tracking-wider shrink-0"
            >
              <Bell size={13} /> Bật Nhận Thông Báo Màn Hình Chờ
            </button>
          )}

          <div className="flex-grow overflow-y-auto space-y-2 pr-1 max-h-[50vh]">
            {notifications && notifications.length > 0 ? (
              notifications.map((n: any) => (
                <div
                  key={n.id}
                  onClick={() => handleNotificationClick(n)}
                  className={`p-3 rounded-2xl border text-xs transition-all relative ${n.isRead
                    ? "bg-gray-50 border-gray-100 opacity-75 hover:bg-gray-100/70 cursor-pointer"
                    : "bg-[#7c4831]/5 border-[#7c4831]/20 font-bold cursor-pointer hover:bg-[#7c4831]/10"
                    }`}
                >
                  {!n.isRead && (
                    <span className="absolute top-3 right-3 w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                  )}
                  <h5 className="text-[#7c4831] font-bold text-[11px]">{n.title}</h5>
                  <p className="text-gray-600 mt-1 leading-relaxed text-[10.5px]">{n.message}</p>
                  <div className="flex items-center justify-between mt-2 pt-1 border-t border-[#7c4831]/5">
                    <span className="text-[9px] text-gray-400 font-mono">{n.createdAt}</span>
                    {(n.link === "requests" || (n.title || "").toLowerCase().includes("ca") || (n.title || "").toLowerCase().includes("đơn") || (n.title || "").toLowerCase().includes("yêu cầu") || (n.message || "").toLowerCase().includes("đổi ca") || (n.message || "").toLowerCase().includes("kéo ca") || (n.message || "").toLowerCase().includes("nghỉ phép")) && (
                      <span className="text-[10px] text-[#7c4831] font-black flex items-center gap-0.5 hover:underline">
                        Xem đơn duyệt →
                      </span>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-xs text-gray-400 italic text-center py-6">Không có thông báo nào.</p>
            )}
          </div>
        </div>
      )}

      {/* Mobile Sidebar Backdrop */}
      {sideOpen && (
        <div
          onClick={() => setSideOpen(false)}
          className="fixed inset-0 bg-[#4B3621]/30 backdrop-blur-sm z-45 lg:hidden transition-all duration-300"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:relative top-0 bottom-0 left-0 z-50 bg-[#FFFFFF] border-r border-gray-200/50 flex flex-col shrink-0 transition-all duration-300 ${sideOpen
          ? "w-64 translate-x-0 shadow-2xl"
          : `-translate-x-full lg:translate-x-0 ${desktopExpanded ? "lg:w-64" : "lg:w-20"}`
          }`}
      >
        <div className="p-4 flex items-center justify-between border-b border-gray-100 min-h-[73px] shrink-0">
          {(sideOpen || (typeof window !== "undefined" && window.innerWidth < 1024) || desktopExpanded) ? (
            <>
              <Link href="/" className="flex items-center gap-2.5 pl-1.5">
                <span className="w-9 h-9 rounded-2xl flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logo.png?v=7" alt="Logo" className="w-6 h-6 object-contain" />
                </span>
                <span className="text-sm font-extrabold uppercase tracking-tight text-[#7c4831]">Quản trị quán</span>
              </Link>
              <button
                onClick={() => setDesktopExpanded(false)}
                className="text-[#7c4831] hover:bg-[#7c4831]/5 transition-all p-1.5 rounded-lg ml-auto hidden lg:flex"
                title="Thu gọn menu"
              >
                <ArrowLeft size={16} />
              </button>
            </>
          ) : (
            <div className="flex flex-col items-center gap-2 mx-auto">
              <button
                onClick={() => setDesktopExpanded(true)}
                className="w-9 h-9 rounded-2xl bg-[#7c4831] flex items-center justify-center text-white transition-all shadow-sm"
                title="Mở rộng menu"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.png?v=7" alt="Logo" className="w-6 h-6 object-contain" />
              </button>
            </div>
          )}
          {/* Mobile Close Button */}
          <button
            onClick={() => setSideOpen(false)}
            className="text-[#7c4831] hover:bg-[#7c4831]/5 transition-all p-1.5 rounded-lg ml-auto lg:hidden flex"
          >
            <X size={16} />
          </button>
        </div>

        {/* Branch Switcher (only shown if admin is assigned to multiple branches) */}
        {adminAllowedLocations.length > 1 && (
          <div className="px-3 pt-3 pb-1 border-b border-gray-100/80">
            {(sideOpen || (typeof window !== "undefined" && window.innerWidth < 1024) || desktopExpanded) ? (
              <div className="space-y-1">
                <span className="text-[9px] font-black uppercase tracking-wider text-gray-400 px-1 flex items-center gap-1">
                  <MapPin size={10} className="text-[#7c4831]" /> Đổi chi nhánh quản lý
                </span>
                <div className="relative">
                  <select
                    value={activeLocation?.id || ""}
                    onChange={(e) => handleSwitchAdminBranch(e.target.value)}
                    className="w-full bg-[#FAF9F6] hover:bg-[#F4EADF]/60 border border-[#7c4831]/20 rounded-xl px-2.5 py-2 text-[11px] font-extrabold text-[#7c4831] focus:outline-none focus:border-[#7c4831] cursor-pointer pr-7"
                    title="Chuyển chi nhánh quản lý"
                  >
                    {adminAllowedLocations.map((loc) => (
                      <option key={loc.locationId} value={loc.locationId}>
                        {loc.locationName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const idx = adminAllowedLocations.findIndex(l => l.locationId === activeLocation?.id);
                  const next = adminAllowedLocations[(idx + 1) % adminAllowedLocations.length];
                  if (next) handleSwitchAdminBranch(next.locationId);
                }}
                className="w-full flex items-center justify-center p-2 rounded-xl bg-[#FAF9F6] hover:bg-[#F4EADF] border border-[#7c4831]/20 text-[#7c4831] transition-all cursor-pointer"
                title={`Chuyển chi nhánh (${activeLocation?.name || ""})`}
              >
                <ArrowLeftRight size={15} />
              </button>
            )}
          </div>
        )}

        <nav className="flex-grow py-5 space-y-1 px-3 overflow-y-auto">
          {menuItems.map(({ key, icon: Icon, label }) => (
            <button
              key={key}
              onClick={() => { handleSetPage(key); if (typeof window !== "undefined" && window.innerWidth < 1024) setSideOpen(false); }}
              className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-xs font-bold uppercase transition-all ${page === key
                ? "sidebar-active"
                : "text-[#4B3621] hover:bg-[#7c4831]/5 hover:text-[#7c4831]"
                } ${(!sideOpen && !desktopExpanded) ? "lg:justify-center" : ""}`}
              id={`admin-nav-${key}`}
              title={(!sideOpen && !desktopExpanded) ? label : undefined}
            >
              <Icon size={16} className="shrink-0" />
              {(sideOpen || (typeof window !== "undefined" && window.innerWidth < 1024) || desktopExpanded) && <span>{label}</span>}
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-gray-100 shrink-0 space-y-1.5">
          <button
            onClick={() => setShowNotification(true)}
            className={`w-full flex items-center gap-2.5 text-xs font-extrabold uppercase text-[#7c4831] p-1.5 rounded-xl hover:bg-[#7c4831]/5 transition-all relative ${(!sideOpen && !desktopExpanded) ? "lg:justify-center" : ""
              }`}
            title={(!sideOpen && !desktopExpanded) ? "Thông báo" : undefined}
          >
            <Bell size={14} className="shrink-0" />
            {(sideOpen || (typeof window !== "undefined" && window.innerWidth < 1024) || desktopExpanded) && <span>Thông báo</span>}
            {(notifications?.filter((n: any) => !n.isRead).length || 0) > 0 && (
              <span className="absolute top-0 left-5 bg-red-500 text-white text-[7px] font-bold rounded-full w-4 h-4 flex items-center justify-center animate-pulse border-2 border-white">
                {notifications.filter((n: any) => !n.isRead).length}
              </span>
            )}
          </button>
          <button
            onClick={handleLogout}
            className={`w-full flex items-center gap-2.5 text-xs font-extrabold uppercase text-[#7c4831] hover:underline p-1.5 rounded-xl hover:bg-[#7c4831]/5 transition-all ${(!sideOpen && !desktopExpanded) ? "lg:justify-center" : ""
              }`}
            title={(!sideOpen && !desktopExpanded) ? "Đăng xuất" : undefined}
          >
            <LogOut size={14} className="shrink-0" />
            {(sideOpen || (typeof window !== "undefined" && window.innerWidth < 1024) || desktopExpanded) && <span>Đăng xuất</span>}
          </button>
        </div>
      </aside>

      {/* Content */}
      <main className="flex-grow flex flex-col min-w-0 min-h-screen overflow-x-hidden overflow-y-auto overscroll-y-contain max-h-screen relative z-10 w-full">
        {/* Mobile Top Header */}
        <header className="flex items-center justify-between px-4 py-3 bg-[#FFFFFF] border-b border-gray-150/70 lg:hidden shrink-0 shadow-xs sticky top-0 z-40">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setSideOpen(true)}
              className="p-2.5 text-[#7c4831] hover:bg-[#7c4831]/5 rounded-xl transition-all mr-1"
              id="mobile-menu-toggle"
            >
              <Menu size={20} />
            </button>
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-2xl flex items-center justify-center border-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.png?v=7" alt="Logo" className="w-[30px] h-[30px]" style={{ borderRadius: "100%" }} />
              </span>
              <div>
                <span className="text-xs font-extrabold uppercase tracking-tight text-[#7c4831] block leading-none">Quản trị quán</span>
                <span className="text-[8px] font-black text-gray-400 uppercase tracking-widest mt-0.5 block leading-none">
                  {activeLocation ? (activeLocation.name.split(" - ").pop() || activeLocation.name) : "THE MOODS"}
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 relative">
            {adminAllowedLocations.length > 1 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowBranchSwitcher(!showBranchSwitcher)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#FAF9F6] border border-[#7c4831]/20 text-[#7c4831] text-[10px] font-extrabold uppercase tracking-tight active:scale-95 transition-all cursor-pointer"
                  title="Chuyển chi nhánh"
                >
                  <ArrowLeftRight size={12} />
                  <span className="max-w-[75px] truncate">Đổi CN</span>
                </button>
                {showBranchSwitcher && (
                  <div className="absolute right-0 mt-2 w-60 bg-white border border-gray-200 rounded-2xl shadow-xl p-1.5 z-50 anim-fadeUp">
                    <div className="px-2.5 py-1.5 text-[9px] font-black uppercase tracking-wider text-gray-400 border-b border-gray-100">
                      Chi nhánh được phân quyền
                    </div>
                    <div className="py-1 space-y-0.5 max-h-60 overflow-y-auto">
                      {adminAllowedLocations.map((loc) => {
                        const isCurrent = activeLocation?.id === loc.locationId;
                        return (
                          <button
                            key={loc.locationId}
                            type="button"
                            onClick={() => handleSwitchAdminBranch(loc.locationId)}
                            className={`w-full text-left px-2.5 py-2 rounded-xl text-[11px] font-bold flex items-center justify-between transition-all cursor-pointer ${
                              isCurrent
                                ? "bg-[#7c4831] text-white"
                                : "text-[#4B3621] hover:bg-[#FAF9F6]"
                            }`}
                          >
                            <span className="truncate pr-2">{loc.locationName}</span>
                            {isCurrent && <Check size={13} className="shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
            <button
              onClick={() => setShowNotification(true)}
              className="p-2.5 text-[#7c4831] hover:bg-[#7c4831]/5 rounded-xl transition-all relative"
            >
              <Bell size={18} />
              {(notifications?.filter((n: any) => !n.isRead).length || 0) > 0 && (
                <span className="absolute -top-0.5 -right-0.5 bg-red-500 text-white text-[7px] font-bold rounded-full w-4 h-4 flex items-center justify-center animate-pulse border border-white">
                  {notifications.filter((n: any) => !n.isRead).length}
                </span>
              )}
            </button>
          </div>
        </header>

        <PullToRefresh onRefresh={handleRefreshAll}>
          <div className="flex-grow p-4 md:p-8 w-full  mx-auto pb-12">
            {renderPage()}
          </div>
        </PullToRefresh>

        {/* Penalty History Modal */}
        {showPenaltyModal && selectedPenaltyEmployee && (() => {
          const selectedEmpPenalties = adjustmentsList
            ? adjustmentsList.filter((a: any) => a.EmployeeId === selectedPenaltyEmployee.userId && a.Type === "penalty" && (!a.Date || (a.Date >= payrollFromDate && a.Date <= payrollToDate)))
            : [];
          const selectedEmpBonuses = adjustmentsList
            ? adjustmentsList.filter((a: any) => a.EmployeeId === selectedPenaltyEmployee.userId && a.Type === "bonus" && (!a.Date || (a.Date >= payrollFromDate && a.Date <= payrollToDate)))
            : [];
          const selectedEmpAdvances = adjustmentsList
            ? adjustmentsList.filter((a: any) => a.EmployeeId === selectedPenaltyEmployee.userId && a.Type === "advance" && (!a.Date || (a.Date >= payrollFromDate && a.Date <= payrollToDate)))
            : [];
          const getModalLatePenaltyAmount = (lateMin: number) => {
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

          const selectedEmpLateLogs = officialSchedulesList
            ? officialSchedulesList
              .filter((s: any) => {
                if (s.userId !== selectedPenaltyEmployee.userId || !s.checkInTime) return false;
                if (s.date < payrollFromDate || s.date > payrollToDate) return false;
                const autoKey = `${s.userId}_${s.date}_${s.startTime}_penalty`;
                const autoRef = `LATE_${s.userId}_${s.date}_${s.startTime}`;
                const hasOverride = adjustmentsList && adjustmentsList.some((a: any) => 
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
                const penaltyAmount = getModalLatePenaltyAmount(lateMin);
                return { ...s, lateMin, penaltyAmount };
              })
              .filter((s: any) => s.lateMin >= 10 && s.penaltyAmount > 0)
            : [];
          const selectedEmpHolidayBonuses = officialSchedulesList
            ? officialSchedulesList
              .filter((s: any) => {
                if (s.userId !== selectedPenaltyEmployee.userId || !s.clockedOut || !s.checkInTime) return false;
                if (s.date < payrollFromDate || s.date > payrollToDate) return false;
                const autoKey = `${s.userId}_${s.date}_${s.startTime}_bonus`;
                const hasOverride = adjustmentsList && adjustmentsList.some((a: any) => 
                  (a.IsAutoOverride && (a.OverrideKey === autoKey || a.AutoKey === autoKey)) ||
                  (a.OverrideKey === autoKey) ||
                  (a.AutoKey === autoKey)
                );
                return !hasOverride;
              })
              .map((s: any) => {
                const matchedHoliday = detailedHolidaysList.find((h: any) => h.Date === s.date);
                if (!matchedHoliday) return null;
                const mult = matchedHoliday.Multiplier > 0 ? matchedHoliday.Multiplier : 2.0;
                const flat = matchedHoliday.FlatBonus || 0;
                if (mult <= 1.0 && flat === 0) return null;

                const staff = staffList.find((emp: any) => emp.id === s.userId);
                const hourlyWage = getStaffHourlyWageForDateClient(s.userId, s.date, staff ? staff.hourlyWage : 25000);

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
                const amount = extraMultSalary + flat;

                if (amount <= 0) return null;

                return {
                  date: s.date,
                  holidayName: matchedHoliday.Note,
                  multiplier: mult,
                  flatBonus: flat,
                  amount: amount,
                  startTime: s.startTime,
                  endTime: s.endTime
                };
              })
              .filter(Boolean)
            : [];

          const sumBonus = selectedEmpBonuses.reduce((acc: number, a: any) => acc + (a.Amount || (a.Quantity * a.AmountPerUnit) || 0), 0) + selectedEmpHolidayBonuses.reduce((acc: number, h: any) => acc + (h.amount || 0), 0);
          const sumPenalty = selectedEmpPenalties.reduce((acc: number, a: any) => acc + (a.Amount || (a.Quantity * a.AmountPerUnit) || 0), 0) + selectedEmpLateLogs.reduce((acc: number, s: any) => acc + (s.penaltyAmount || 0), 0);
          const sumAdvance = selectedEmpAdvances.reduce((acc: number, a: any) => acc + (a.Amount || (a.Quantity * a.AmountPerUnit) || 0), 0);
          const netAdjust = sumBonus - sumPenalty - sumAdvance;

          return (
            <ModalPortal>
              <div 
                className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
                onClick={() => { setShowPenaltyModal(false); setSelectedPenaltyEmployee(null); }}
              >
                <div 
                  className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border border-gray-100 anim-scaleIn flex flex-col max-h-[90vh] overflow-hidden my-auto"
                  onClick={e => e.stopPropagation()}
                >
                  {/* Header (Cố định ở trên) */}
                  <div className="flex justify-between items-center border-b border-gray-100 px-5 sm:px-6 py-4 shrink-0 bg-white">
                    <div className="min-w-0 pr-2">
                      <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#7c4831] flex items-center gap-1.5 truncate">
                        <Award size={17} className="text-amber-600 shrink-0" /> Lịch Sử Thưởng & Phạt Nhân Viên
                      </h3>
                      <p className="text-[10px] font-bold text-gray-500 uppercase mt-0.5 truncate">
                        {selectedPenaltyEmployee.fullName} ({selectedPenaltyEmployee.phoneNumber})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setShowPenaltyModal(false); setSelectedPenaltyEmployee(null); }}
                      className="text-gray-400 hover:text-gray-700 hover:bg-gray-100 p-1.5 rounded-xl transition-all cursor-pointer shrink-0"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  {/* Body (Cuộn mượt bên trong, không bao giờ tràn ra ngoài khung) */}
                  <div className="p-4 sm:p-6 overflow-y-auto flex-1 min-h-0 space-y-4">
                    {/* 1. Bonuses Section */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center border-b border-gray-100 pb-1">
                        <h4 className="text-xs font-black uppercase text-[#7c4831] flex items-center gap-1">
                          🎁 Khoản thưởng
                        </h4>
                        {selectedEmpBonuses.length > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full">
                            {selectedEmpBonuses.length} khoản
                          </span>
                        )}
                      </div>
                      {selectedEmpBonuses.length === 0 ? (
                        <p className="text-xs text-gray-400 italic">Không ghi nhận khoản thưởng thủ công.</p>
                      ) : (
                        <div className="space-y-2">
                          {selectedEmpBonuses.map((a: any, idx: number) => (
                            <div key={idx} className="p-3 bg-emerald-50/60 border border-emerald-100 rounded-xl text-xs space-y-1">
                              <div className="flex justify-between font-bold text-emerald-800">
                                <span>{a.Note || "Thưởng nóng"}</span>
                                <span>+{a.Amount?.toLocaleString("vi-VN")}đ</span>
                              </div>
                              <div className="flex justify-between text-[10px] text-gray-500 font-bold uppercase">
                                <span>Ngày: {a.Date}</span>
                                <span>{a.Unit === "lan" ? `Số lần: ${a.Quantity} x ${a.AmountPerUnit?.toLocaleString("vi-VN")}đ` : "Số tiền cố định"}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 1b. Holiday Work Bonuses Section */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center border-b border-gray-100 pb-1">
                        <h4 className="text-xs font-black uppercase text-[#7c4831] flex items-center gap-1">
                          🎉 Thưởng đi làm ngày lễ
                        </h4>
                        {selectedEmpHolidayBonuses.length > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full">
                            {selectedEmpHolidayBonuses.length} ca
                          </span>
                        )}
                      </div>
                      {selectedEmpHolidayBonuses.length === 0 ? (
                        <p className="text-xs text-gray-400 italic">Không ghi nhận thưởng đi làm ngày lễ.</p>
                      ) : (
                        <div className="space-y-2">
                          {selectedEmpHolidayBonuses.map((h: any, idx: number) => (
                            <div key={idx} className="p-3 bg-amber-50/60 border border-amber-100 rounded-xl text-xs space-y-1">
                              <div className="flex justify-between font-bold text-amber-800">
                                <span>Đi làm ngày lễ: {h.holidayName} ({h.startTime} - {h.endTime})</span>
                                <span>+{h.amount?.toLocaleString("vi-VN")}đ</span>
                              </div>
                              <div className="flex justify-between text-[10px] text-gray-500 font-bold uppercase">
                                <span>Ngày: {h.date}</span>
                                <span>Hệ số: x{h.multiplier}{h.flatBonus > 0 ? ` + ${h.flatBonus.toLocaleString("vi-VN")}đ` : ""}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 2. Late Penalty Section */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center border-b border-gray-100 pb-1">
                        <h4 className="text-xs font-black uppercase text-[#7c4831] flex items-center gap-1">
                          🕒 Vi phạm đi trễ (Dựa trên Clock-in)
                        </h4>
                        {selectedEmpLateLogs.length > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 bg-rose-100 text-rose-800 rounded-full">
                            {selectedEmpLateLogs.length} lần
                          </span>
                        )}
                      </div>
                      {selectedEmpLateLogs.length === 0 ? (
                        <p className="text-xs text-gray-400 italic">Không ghi nhận đi trễ (từ 10 phút trở lên).</p>
                      ) : (
                        <div className="space-y-2">
                          {selectedEmpLateLogs.map((sched: any) => (
                            <div key={sched.id} className="p-3 bg-rose-50/60 border border-rose-100 rounded-xl text-xs space-y-1">
                              <div className="flex justify-between items-center font-bold text-[#7A2F1E]">
                                <span>Điểm danh trễ ca {sched.startTime} - {sched.endTime}</span>
                                <span className="text-rose-600 font-black">
                                  -{sched.penaltyAmount?.toLocaleString("vi-VN")}đ
                                </span>
                              </div>
                              <div className="flex justify-between items-center text-gray-600 font-semibold text-[11px]">
                                <span>Ngày: {sched.date} • Ghi nhận trễ {sched.lateMin} phút</span>
                                <span className="font-mono text-gray-500 text-[10px]">({sched.checkInTime})</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 3. Individual Adjustments Section */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center border-b border-gray-100 pb-1">
                        <h4 className="text-xs font-black uppercase text-[#7c4831] flex items-center gap-1">
                          💸 Khoản phạt
                        </h4>
                        {selectedEmpPenalties.length > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 bg-gray-200 text-gray-800 rounded-full">
                            {selectedEmpPenalties.length} khoản
                          </span>
                        )}
                      </div>
                      {selectedEmpPenalties.length === 0 ? (
                        <p className="text-xs text-gray-400 italic">Không ghi nhận khoản phạt thủ công.</p>
                      ) : (
                        <div className="space-y-2">
                          {selectedEmpPenalties.map((a: any, idx: number) => (
                            <div key={idx} className="p-3 bg-gray-50 border border-gray-200 rounded-xl text-xs space-y-1">
                              <div className="flex justify-between font-bold text-[#4B3621]">
                                <span>{a.Note || "Phạt hành chính"}</span>
                                <span className="text-rose-600 font-bold">-{a.Amount?.toLocaleString("vi-VN")}đ</span>
                              </div>
                              <div className="flex justify-between text-[10px] text-gray-500 font-bold uppercase">
                                <span>Ngày: {a.Date}</span>
                                <span>{a.Unit === "he_so" ? `Hệ số: ${a.Quantity} x ${a.AmountPerUnit?.toLocaleString("vi-VN")}đ` : "Số tiền cố định"}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 4. Salary Advance Section */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center border-b border-gray-100 pb-1">
                        <h4 className="text-xs font-black uppercase text-[#7c4831] flex items-center gap-1">
                          💰 Khoản tạm ứng lương
                        </h4>
                        {selectedEmpAdvances.length > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full">
                            {selectedEmpAdvances.length} khoản
                          </span>
                        )}
                      </div>
                      {selectedEmpAdvances.length === 0 ? (
                        <p className="text-xs text-gray-400 italic">Không ghi nhận tạm ứng lương.</p>
                      ) : (
                        <div className="space-y-2">
                          {selectedEmpAdvances.map((a: any, idx: number) => (
                            <div key={idx} className="p-3 bg-amber-50/40 border border-amber-150 rounded-xl text-xs space-y-1">
                              <div className="flex justify-between font-bold text-[#4B3621]">
                                <span>{a.Note || "Tạm ứng lương"}</span>
                                <span className="text-amber-700 font-bold">-{a.Amount?.toLocaleString("vi-VN")}đ</span>
                              </div>
                              <div className="flex justify-between text-[10px] text-gray-500 font-bold uppercase">
                                <span>Ngày: {a.Date}</span>
                                <span>Số tiền cố định</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Summary Section Card */}
                    <div className="p-4 bg-gradient-to-br from-gray-50 to-amber-50/30 rounded-2xl border border-gray-200/80 space-y-2 text-xs font-bold uppercase">
                      <div className="flex justify-between items-center text-emerald-700">
                        <span>Tổng tiền thưởng:</span>
                        <span className="font-black">+{sumBonus.toLocaleString("vi-VN")}đ</span>
                      </div>
                      <div className="flex justify-between items-center text-rose-600">
                        <span>Tổng khấu trừ phạt:</span>
                        <span className="font-black">-{sumPenalty.toLocaleString("vi-VN")}đ</span>
                      </div>
                      <div className="flex justify-between items-center text-amber-700">
                        <span>Tổng tạm ứng:</span>
                        <span className="font-black">-{sumAdvance.toLocaleString("vi-VN")}đ</span>
                      </div>
                      <div className="flex justify-between items-center text-[#7c4831] border-t border-dashed border-gray-200 pt-2 text-xs">
                        <span>Thực lĩnh điều chỉnh:</span>
                        <span className="text-base font-black">
                          {netAdjust >= 0 ? "+" : ""}
                          {netAdjust.toLocaleString("vi-VN")}đ
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Footer (Cố định ở dưới) */}
                  <div className="px-5 py-3.5 sm:px-6 bg-gray-50 border-t border-gray-100 flex items-center justify-between gap-3 shrink-0">
                    <div className="text-xs text-gray-600 min-w-0">
                      <span className="font-medium text-gray-500">Thực lĩnh Đ/C: </span>
                      <span className={`font-black text-sm ${netAdjust >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                        {netAdjust >= 0 ? "+" : ""}{netAdjust.toLocaleString("vi-VN")}đ
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setShowPenaltyModal(false); setSelectedPenaltyEmployee(null); }}
                      className="btn btn-primary px-5 py-2 text-xs font-bold rounded-xl shrink-0"
                    >
                      Đóng
                    </button>
                  </div>
                </div>
              </div>
            </ModalPortal>
          );
        })()}

        {/* Shift Details Modal */}
        {showShiftDetailsModal && selectedShiftDetailsStaff && (
          <ModalPortal>
            <div
              className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
              onClick={() => { setShowShiftDetailsModal(false); setSelectedShiftDetailsStaff(null); }}
            >
              <div
                className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] shadow-2xl flex flex-col overflow-hidden border border-gray-150 my-auto animate-scale-up"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Modal Header */}
                <div className="p-5 border-b border-gray-150 flex items-center justify-between bg-gradient-to-r from-blue-50/50 to-white">
                  <div>
                    <h3 className="text-base sm:text-lg font-black text-[#7c4831] uppercase tracking-tight flex items-center gap-2">
                      <span>⏱️ Chi tiết ca làm:</span>
                      <span className="text-blue-900">{selectedShiftDetailsStaff.fullName}</span>
                    </h3>
                    <p className="text-xs text-gray-500 font-semibold mt-0.5">
                      Kỳ tính lương từ <span className="font-bold text-[#7c4831]">{payrollFromDate}</span> đến <span className="font-bold text-[#7c4831]">{payrollToDate}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowShiftDetailsModal(false);
                      setSelectedShiftDetailsStaff(null);
                    }}
                    className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center text-sm font-bold transition-all cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                {/* Summary Stats */}
                <div className="p-4 bg-blue-50/30 border-b border-blue-150/40 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                  <div className="bg-white p-2.5 rounded-2xl border border-blue-100 shadow-sm">
                    <span className="text-[10px] uppercase font-bold text-gray-400 block">Số ca ghi nhận</span>
                    <span className="text-base font-black text-blue-950">{selectedShiftDetailsStaff.details?.length || 0} ca</span>
                  </div>
                  <div className="bg-white p-2.5 rounded-2xl border border-blue-100 shadow-sm">
                    <span className="text-[10px] uppercase font-bold text-gray-400 block">Tổng giờ làm</span>
                    <span className="text-base font-black text-blue-700">{selectedShiftDetailsStaff.totalWorkedHours}h</span>
                  </div>
                  <div className="bg-white p-2.5 rounded-2xl border border-blue-100 shadow-sm">
                    <span className="text-[10px] uppercase font-bold text-gray-400 block">Lương / giờ</span>
                    <span className="text-base font-black text-gray-700">{selectedShiftDetailsStaff.hourlyWage?.toLocaleString("vi-VN")}đ</span>
                  </div>
                  <div className="bg-white p-2.5 rounded-2xl border border-blue-100 shadow-sm">
                    <span className="text-[10px] uppercase font-bold text-gray-400 block">Lương cơ bản</span>
                    <span className="text-base font-black text-emerald-700">{selectedShiftDetailsStaff.baseSalary?.toLocaleString("vi-VN")}đ</span>
                    {(() => {
                      const totalHolExtra = (selectedShiftDetailsStaff.details || []).reduce((sum: number, d: any) => sum + (d.holidayExtraPay || 0), 0);
                      return totalHolExtra > 0 ? (
                        <span className="text-[9.5px] font-bold text-rose-600 block mt-0.5">
                          + {totalHolExtra.toLocaleString("vi-VN")}đ lễ (ở cột Thưởng)
                        </span>
                      ) : null;
                    })()}
                  </div>
                </div>

                {/* Shifts Table */}
                <div className="p-4 overflow-y-auto max-h-[55vh]">
                  {(!selectedShiftDetailsStaff.details || selectedShiftDetailsStaff.details.length === 0) ? (
                    <div className="p-8 text-center text-gray-400 italic">Không có dữ liệu ca làm việc chi tiết.</div>
                  ) : (
                    <table className="w-full text-left text-xs border-collapse whitespace-nowrap">
                      <thead>
                        <tr className="bg-gray-50 text-[#7c4831] uppercase text-[9px] font-black tracking-wider border-b border-gray-150">
                          <th className="px-4 py-3">Ngày</th>
                          <th className="px-4 py-3">Khung ca xếp</th>
                          <th className="px-4 py-3 text-center">Giờ vào</th>
                          <th className="px-4 py-3 text-center">Giờ ra</th>
                          <th className="px-4 py-3 text-right">Giờ tính công</th>
                          <th className="px-4 py-3 text-right">Lương/giờ</th>
                          <th className="px-4 py-3 text-right">Lương ca</th>
                          <th className="px-4 py-3 text-center">Phụ cấp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 font-semibold text-[#4B3621]">
                        {selectedShiftDetailsStaff.details.map((d: any, idx: number) => {
                          const checkInTimeOnly = d.checkIn ? (d.checkIn.includes(" ") ? d.checkIn.split(" ")[1] : d.checkIn) : "--:--";
                          const checkOutTimeOnly = d.checkOut ? (d.checkOut.includes(" ") ? d.checkOut.split(" ")[1] : d.checkOut) : "--:--";
                          return (
                            <tr key={d.attId || idx} className={`hover:bg-blue-50/20 transition-colors ${d.isHoliday ? "bg-rose-50/30" : ""}`}>
                              <td className="px-4 py-3 font-mono font-bold">
                                <div className="flex items-center gap-1.5">
                                  <span>{d.date}</span>
                                  {d.isHoliday && (
                                    <span className="text-[9px] bg-rose-100 text-rose-800 border border-rose-200 px-1.5 py-0.5 rounded font-black" title={d.holidayName || "Ngày lễ"}>
                                      🎉 Lễ ×{d.holidayMultiplier || 2}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3 font-mono text-gray-600">
                                {d.isExtension ? (
                                  <span className="pill pill-purple text-[10px]">Kéo ca</span>
                                ) : (
                                  `${d.schedStart ? (d.schedStart.includes(" ") ? d.schedStart.split(" ")[1]?.substring(0, 5) : d.schedStart) : "--"} - ${d.schedEnd ? (d.schedEnd.includes(" ") ? d.schedEnd.split(" ")[1]?.substring(0, 5) : d.schedEnd) : "--"}`
                                )}
                              </td>
                              <td className="px-4 py-3 text-center font-mono font-bold text-emerald-700">
                                {checkInTimeOnly}
                              </td>
                              <td className="px-4 py-3 text-center font-mono font-bold text-amber-800">
                                {checkOutTimeOnly}
                              </td>
                              <td className="px-4 py-3 text-right font-black text-blue-900">
                                {d.hours}h
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-gray-600">
                                {d.hourlyWage?.toLocaleString("vi-VN")}đ
                              </td>
                              <td className="px-4 py-3 text-right font-black text-emerald-700">
                                <div>{((d.basePay || 0) + (d.holidayExtraPay || 0)).toLocaleString("vi-VN")}đ</div>
                                {d.isHoliday && (d.holidayExtraPay || 0) > 0 && (
                                  <div className="text-[9px] font-bold text-rose-600">
                                    ({d.basePay?.toLocaleString("vi-VN")}đ × {d.holidayMultiplier || 2}{d.holidayFlatBonus > 0 ? ` + ${d.holidayFlatBonus.toLocaleString("vi-VN")}đ` : ""})
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  {d.isSecurity && (
                                    <span className="text-[9px] bg-blue-50 text-blue-800 border border-blue-200 px-1 py-0.5 rounded font-bold" title="Phụ cấp bảo vệ">
                                      🛡️ BV
                                    </span>
                                  )}
                                  {d.isNightShift && (
                                    <span className="text-[9px] bg-purple-50 text-purple-800 border border-purple-200 px-1 py-0.5 rounded font-bold" title="Phụ cấp ca khuya">
                                      🌙 Khuya
                                    </span>
                                  )}
                                  {!d.isSecurity && !d.isNightShift && (
                                    <span className="text-gray-300">-</span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>

                {/* Modal Footer */}
                <div className="p-4 border-t border-gray-150 bg-gray-50 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setShowShiftDetailsModal(false);
                      setSelectedShiftDetailsStaff(null);
                    }}
                    className="btn btn-secondary px-6 py-2 text-xs font-bold"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            </div>
          </ModalPortal>
        )}

        {/* Modal Sắp xếp thứ tự nhân sự trên Bảng lương (tối ưu cho Mobile Bottom Sheet) */}
        {showPayrollReorderModal && (
          <ModalPortal>
            <div
              className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs sm:p-4"
              onClick={() => !payrollOrderSaving && setShowPayrollReorderModal(false)}
            >
              <div
                className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg shadow-2xl border border-gray-100 flex flex-col max-h-[88vh] overflow-hidden"
                onClick={e => e.stopPropagation()}
              >
                {/* Drag bar indicator on mobile */}
                <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
                  <div className="w-10 h-1 rounded-full bg-gray-300" />
                </div>

                {/* Header */}
                <div className="flex justify-between items-center border-b border-gray-100 px-4 sm:px-5 py-3.5 shrink-0 bg-white">
                  <div>
                    <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#7c4831] flex items-center gap-1.5">
                      <ArrowUpDown size={15} className="shrink-0" /> Sắp Xếp Thứ Tự Bảng Lương
                    </h3>
                    <p className="text-[11px] font-semibold text-gray-500 mt-0.5">
                      Kéo biểu tượng ⋮⋮, chọn số thứ tự hoặc bấm ↑↓ • File Excel tự cập nhật theo thứ tự này
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={payrollOrderSaving}
                    onClick={() => setShowPayrollReorderModal(false)}
                    className="text-gray-400 hover:text-gray-700 hover:bg-gray-100 p-2 rounded-xl transition-all cursor-pointer shrink-0"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Body: Vertical touch-friendly list */}
                <div className="p-3 sm:p-4 overflow-y-auto flex-1 min-h-0 space-y-2 bg-[#FAF9F6]">
                  {reorderDraftList.map((item: any, idx: number) => {
                    const isTouchDragged = touchDragIdx === idx;
                    const isTouchOver = touchOverIdx === idx && touchDragIdx !== null && touchDragIdx !== idx;
                    return (
                      <div
                        key={item.userId}
                        data-reorder-idx={idx}
                        draggable
                        onDragStart={e => {
                          setTouchDragIdx(idx);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragOver={e => {
                          e.preventDefault();
                          if (touchOverIdx !== idx) setTouchOverIdx(idx);
                        }}
                        onDrop={e => {
                          e.preventDefault();
                          if (touchDragIdx !== null && touchDragIdx !== idx) {
                            moveDraftPayrollStaff(touchDragIdx, idx);
                          }
                          setTouchDragIdx(null);
                          setTouchOverIdx(null);
                        }}
                        onDragEnd={() => {
                          setTouchDragIdx(null);
                          setTouchOverIdx(null);
                        }}
                        className={`flex items-center gap-2.5 p-2.5 sm:p-3 rounded-2xl bg-white border transition-all select-none ${
                          isTouchDragged
                            ? "opacity-60 border-[#7c4831] shadow-md scale-[1.01]"
                            : isTouchOver
                            ? "border-t-2 border-t-[#7c4831] border-[#7c4831]/40 bg-amber-50/40"
                            : "border-gray-200/80 shadow-2xs"
                        }`}
                      >
                        {/* Touch + Mouse drag handle */}
                        <div
                          className="w-9 h-9 flex items-center justify-center rounded-xl text-gray-400 hover:text-[#7c4831] hover:bg-amber-50 touch-none cursor-grab active:cursor-grabbing shrink-0"
                          title="Giữ và kéo để đổi vị trí"
                          onTouchStart={() => {
                            setTouchDragIdx(idx);
                            setTouchOverIdx(idx);
                          }}
                          onTouchMove={e => {
                            if (touchDragIdx === null) return;
                            const touch = e.touches[0];
                            if (!touch) return;
                            const el = document.elementFromPoint(touch.clientX, touch.clientY)?.closest("[data-reorder-idx]") as HTMLElement | null;
                            if (el) {
                              const over = Number(el.getAttribute("data-reorder-idx"));
                              if (!isNaN(over) && over !== touchOverIdx) {
                                setTouchOverIdx(over);
                              }
                            }
                          }}
                          onTouchEnd={() => {
                            if (touchDragIdx !== null && touchOverIdx !== null && touchDragIdx !== touchOverIdx) {
                              moveDraftPayrollStaff(touchDragIdx, touchOverIdx);
                            }
                            setTouchDragIdx(null);
                            setTouchOverIdx(null);
                          }}
                        >
                          <GripVertical size={18} />
                        </div>

                        {/* Quick position jump dropdown (1 tap on mobile) */}
                        <select
                          aria-label={`Vị trí của ${item.fullName}`}
                          value={idx}
                          onChange={e => moveDraftPayrollStaff(idx, Number(e.target.value))}
                          className="h-9 px-2 rounded-xl bg-[#FAF9F6] border border-gray-200 text-xs font-black text-[#7c4831] shrink-0 cursor-pointer"
                        >
                          {reorderDraftList.map((_: any, pos: number) => (
                            <option key={pos} value={pos}>
                              #{pos + 1}
                            </option>
                          ))}
                        </select>

                        {/* Staff info */}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-black text-[#4B3621] uppercase truncate">{item.fullName}</p>
                          <p className="text-[11px] font-semibold text-gray-400 truncate">{item.phoneNumber}</p>
                        </div>

                        {/* Large thumb-friendly Up / Down buttons */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveDraftPayrollStaff(idx, idx - 1)}
                            className="w-9 h-9 rounded-xl bg-[#FAF9F6] border border-gray-200 hover:border-[#7c4831] hover:bg-amber-50 text-[#7c4831] flex items-center justify-center disabled:opacity-25 disabled:cursor-not-allowed active:scale-90 transition-all cursor-pointer"
                            title="Đưa lên"
                          >
                            <ArrowUp size={16} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === reorderDraftList.length - 1}
                            onClick={() => moveDraftPayrollStaff(idx, idx + 1)}
                            className="w-9 h-9 rounded-xl bg-[#FAF9F6] border border-gray-200 hover:border-[#7c4831] hover:bg-amber-50 text-[#7c4831] flex items-center justify-center disabled:opacity-25 disabled:cursor-not-allowed active:scale-90 transition-all cursor-pointer"
                            title="Đưa xuống"
                          >
                            <ArrowDown size={16} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Sticky Footer */}
                <div className="p-3.5 sm:px-5 bg-white border-t border-gray-100 flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={payrollOrderSaving}
                    onClick={() => setShowPayrollReorderModal(false)}
                    className="btn btn-ghost flex-1 py-3 text-xs font-bold border border-gray-200 rounded-xl cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    disabled={payrollOrderSaving}
                    onClick={handleSaveReorderModal}
                    className="btn btn-primary flex-[2] py-3 text-xs font-extrabold uppercase tracking-wider rounded-xl flex items-center justify-center gap-1.5 cursor-pointer active:scale-98"
                  >
                    {payrollOrderSaving ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" />
                        <span>Đang lưu...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle size={14} />
                        <span>Lưu thứ tự ({reorderDraftList.length})</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </ModalPortal>
        )}

        {/* Modal Xem trước / Lưu ảnh cho Điện thoại iPhone & Android */}
        {previewExportModal && (
          <ModalPortal>
            <div 
              className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
              onClick={() => setPreviewExportModal(null)}
            >
              <div 
                className="bg-white rounded-3xl w-full max-w-xl shadow-2xl border border-gray-100 flex flex-col max-h-[92vh] overflow-hidden my-auto"
                onClick={e => e.stopPropagation()}
              >
                {/* Header */}
                <div className="flex justify-between items-center border-b border-gray-100 px-5 py-4 shrink-0 bg-white">
                  <div>
                    <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#7c4831] flex items-center gap-1.5">
                      <Camera size={16} className="text-amber-600 shrink-0" /> {previewExportModal.title}
                    </h3>
                    <p className="text-[11px] font-bold text-gray-500 mt-0.5">
                      📱 Mẹo: Nhấn giữ vào ảnh để chọn <span className="text-[#7c4831]">"Lưu hình ảnh"</span> hoặc <span className="text-blue-600">"Gửi qua Zalo"</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewExportModal(null)}
                    className="text-gray-400 hover:text-gray-700 hover:bg-gray-100 p-1.5 rounded-xl transition-all cursor-pointer shrink-0"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Body: Cuộn xem ảnh */}
                <div className="p-3 sm:p-4 overflow-y-auto flex-1 min-h-0 bg-stone-100/70 flex flex-col items-center justify-center">
                  <img
                    src={previewExportModal.url}
                    alt="Bảng lương The Moods"
                    className="w-full h-auto rounded-xl border border-stone-200 shadow-md max-w-full"
                  />
                </div>

                {/* Footer Buttons */}
                <div className="p-3.5 sm:px-5 bg-gray-50 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2">
                    <a
                      href={previewExportModal.url}
                      download={previewExportModal.fileName}
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-[#7c4831] hover:bg-[#5e3524] text-white flex items-center gap-1.5 transition-all shadow-xs"
                    >
                      <Download size={14} />
                      <span>Tải về máy</span>
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewExportModal(null)}
                    className="btn btn-secondary px-4 py-2 text-xs font-bold rounded-xl"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            </div>
          </ModalPortal>
        )}
      </main>
    </div>
  );
}

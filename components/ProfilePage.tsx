import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    ArrowLeft, Camera, LogOut, Loader2,
    User, Mail, Globe, AtSign, Quote, LayoutDashboard, RefreshCw,
    HardDrive, Trash2, BookOpen
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Page } from '../types';
import { useAuthStore } from '../stores/useAuthStore';
import { Toast, useToast } from './Toast';
import { checkOtaUpdate, applyOtaUpdate, OtaCheckResult } from '../utils/otaUpdater';
import {
    getOfflineStorageStats,
    clearBookOfflineCache,
    clearAllBooksOfflineCache,
    OfflineStorageStats,
} from '../utils/db';

interface ProfilePageProps {
    onBack: () => void;
    onNavigate?: (page: Page) => void;
    onClearBookCache?: (bookIds: string[]) => void;
}

const formatBytes = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

export const ProfilePage: React.FC<ProfilePageProps> = ({ onBack, onNavigate, onClearBookCache }) => {
    const { user, signOut } = useAuthStore();
    const { toast, showToast, hideToast } = useToast();

    const [loading, setLoading] = useState(false);
    const [fullName, setFullName] = useState('');
    const [username, setUsername] = useState('');
    const [website, setWebsite] = useState('');
    const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
    const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
    const [otaChecking, setOtaChecking] = useState(false);
    const [otaResult, setOtaResult] = useState<OtaCheckResult | null>(null);
    const isNativeApp = Capacitor.isNativePlatform();

    const [storageStats, setStorageStats] = useState<OfflineStorageStats | null>(null);
    const [storageLoading, setStorageLoading] = useState(false);
    const [clearingBookId, setClearingBookId] = useState<string | null>(null);
    const [clearingAll, setClearingAll] = useState(false);
    const [showClearAllConfirm, setShowClearAllConfirm] = useState(false);

    const loadStorageStats = async () => {
        try {
            setStorageLoading(true);
            const stats = await getOfflineStorageStats();
            setStorageStats(stats);
        } catch (error) {
            console.error('Failed to load offline storage stats:', error);
        } finally {
            setStorageLoading(false);
        }
    };

    const handleClearBookCache = async (bookId: string, title: string) => {
        try {
            setClearingBookId(bookId);
            await clearBookOfflineCache(bookId);
            onClearBookCache?.([bookId]);
            await loadStorageStats();
            showToast(`Offline data removed for "${title}"`, 'success');
        } catch (error) {
            console.error('Failed to clear book cache:', error);
            showToast('Failed to remove offline data', 'error');
        } finally {
            setClearingBookId(null);
        }
    };

    const handleClearAllCache = async () => {
        try {
            setClearingAll(true);
            const clearedIds = await clearAllBooksOfflineCache();
            if (clearedIds.length > 0) {
                onClearBookCache?.(clearedIds);
            }
            await loadStorageStats();
            setShowClearAllConfirm(false);
            showToast('All offline book data cleared', 'success');
        } catch (error) {
            console.error('Failed to clear all book cache:', error);
            showToast('Failed to clear offline data', 'error');
        } finally {
            setClearingAll(false);
        }
    };

    const handleCheckUpdates = async () => {
        setOtaChecking(true);
        try {
            const res = await checkOtaUpdate();
            setOtaResult(res);
            if (res.status === 'up-to-date') {
                showToast("You're on the latest version", 'success');
            } else if (res.status === 'error') {
                showToast(`Update check failed: ${res.error}`, 'error');
            }
        } finally {
            setOtaChecking(false);
        }
    };

    const fileInputRef = useRef<HTMLInputElement>(null);

    // --- Animation Variants ---
    const pageVariants = {
        initial: { opacity: 0 },
        animate: { opacity: 1, transition: { duration: 0.6 } },
        exit: { opacity: 0 }
    };

    const contentVariants = {
        initial: { y: 20, opacity: 0 },
        animate: { y: 0, opacity: 1, transition: { delay: 0.2, duration: 0.5 } }
    };

    useEffect(() => {
        if (user) loadProfile();
    }, [user]);

    useEffect(() => {
        void loadStorageStats();
    }, []);

    const loadProfile = async () => {
        try {
            setLoading(true);
            const { getUserProfile } = await import('../lib/supabaseDb');
            const profile = await getUserProfile();
            if (profile) {
                setFullName(profile.full_name || '');
                setUsername(profile.username || '');
                setWebsite(profile.website || '');
                setAvatarUrl(profile.avatar_url);
            }
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const handleUpdateProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            setLoading(true);
            const { updateUserProfile } = await import('../lib/supabaseDb');
            await updateUserProfile({
                full_name: fullName,
                username,
                website,
                avatar_url: avatarUrl || undefined,
            });
            showToast('Profile updated successfully', 'success');
        } catch (error) {
            showToast('Failed to update', 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleAvatarUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        if (!event.target.files || event.target.files.length === 0) return;
        try {
            setLoading(true);
            const file = event.target.files[0];
            const fileExt = file.name.split('.').pop();
            const fileName = `${user?.id}-${Math.random()}.${fileExt}`;
            const filePath = `avatars/${fileName}`;

            const { supabase } = await import('../lib/supabase');

            let { error: uploadError } = await supabase.storage.from('avatars').upload(filePath, file);
            if (uploadError) throw uploadError;

            const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(filePath);
            setAvatarUrl(publicUrl);

            // Auto save
            const { updateUserProfile } = await import('../lib/supabaseDb');
            await updateUserProfile({ avatar_url: publicUrl });

            showToast('Photo updated', 'success');
        } catch (error) {
            showToast('Error uploading', 'error');
        } finally {
            setLoading(false);
        }
    };

    return (
        <motion.div
            variants={pageVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="fixed inset-0 z-50 flex flex-col md:flex-row bg-white dark:bg-black text-[#2D2A26] dark:text-[#F5F5F4] font-sans overflow-hidden"
        >
            <Toast {...toast} onClose={hideToast} />

            {/* --- LEFT COLUMN: MOODY / IMAGE SIDE (Desktop) / HEADER (Mobile) --- */}
            <div className="w-full md:w-[40%] lg:w-[35%] bg-[#1a1614] relative flex flex-col justify-between p-8 md:p-12 text-[#F8F5F1] overflow-hidden shrink-0">
                {/* Background Image Effect */}
                <div className="absolute inset-0 z-0">
                    <img
                        src="https://images.unsplash.com/photo-1544947950-fa07a98d237f?q=80&w=800&auto=format&fit=crop"
                        alt="Library"
                        className="w-full h-full object-cover opacity-60"
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-[#1a1614]/30 via-[#1a1614]/60 to-[#1a1614] z-10" />
                </div>

                {/* Top Nav (Left) */}
                <div className="relative z-20 flex justify-between items-center md:block">
                    <button
                        onClick={onBack}
                        className="flex items-center gap-2 text-white/60 hover:text-white transition-colors group"
                    >
                        <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
                        <span className="text-xs font-medium tracking-wide uppercase">Back</span>
                    </button>
                    {/* Mobile Title */}
                    <span className="md:hidden font-serif text-lg italic">Profile</span>
                </div>

                {/* Avatar Section (Centered in Left Panel) */}
                <div className="relative z-20 flex flex-col items-center text-center mt-8 md:mt-0">
                    <div
                        className="relative group cursor-pointer mb-6"
                        onClick={() => fileInputRef.current?.click()}
                    >
                        <div className="w-24 h-24 md:w-36 md:h-36 rounded-full overflow-hidden border-4 border-[#F8F5F1]/10 shadow-2xl relative">
                            {avatarUrl ? (
                                <img src={avatarUrl} alt="User" className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" />
                            ) : (
                                <div className="w-full h-full bg-[#2D2A26] flex items-center justify-center text-white/20">
                                    <User size={40} strokeWidth={1} />
                                </div>
                            )}
                            {/* Overlay */}
                            <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                <Camera size={20} className="text-white drop-shadow-md" />
                            </div>
                        </div>
                        <div className="absolute -bottom-1 -right-1 bg-[#6B8E6D] text-white p-1.5 rounded-full shadow-lg md:hidden">
                            <Camera size={12} />
                        </div>
                        <input type="file" ref={fileInputRef} onChange={handleAvatarUpload} accept="image/*" className="hidden" />
                    </div>

                    <h2 className="text-2xl md:text-3xl font-serif leading-tight mb-1">
                        {fullName || 'Your Name'}
                    </h2>
                    <p className="text-white/50 text-xs md:text-sm font-medium tracking-wide">
                        @{username || 'username'}
                    </p>
                </div>

                {/* Bottom Quote (Desktop Only) */}
                <div className="relative z-20 hidden md:block">
                    <Quote size={24} className="text-white/20 mb-3" />
                    <p className="font-serif text-xl leading-snug text-white/90 italic">
                        "A reader lives a thousand lives before he dies."
                    </p>
                    <div className="flex items-center gap-4 mt-4 pt-4 border-t border-white/10">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-white/40">George R.R. Martin</span>
                    </div>
                </div>
            </div>

            {/* --- RIGHT COLUMN: FORM SIDE --- */}
            <div className="flex-1 bg-white dark:bg-black overflow-y-auto w-full">
                <div className="max-w-2xl mx-auto px-6 py-10 md:p-16 lg:p-24 min-h-full flex flex-col justify-center">

                    <motion.div variants={contentVariants} initial="initial" animate="animate">
                        <div className="mb-8 text-center md:text-left">
                            <h1 className="font-serif text-3xl md:text-4xl text-[#3D3028] dark:text-[#F5F5F4] mb-2 font-medium">Edit Profile</h1>
                            <p className="text-[#3D3028]/50 dark:text-[#F5F5F4]/50 text-sm">Update your personal details.</p>
                        </div>

                        <form onSubmit={handleUpdateProfile} className="space-y-5">

                            {/* Input Group: Full Name */}
                            <div className="space-y-1.5">
                                <label className="text-[10px] font-bold text-[#3D3028]/40 dark:text-[#F5F5F4]/40 uppercase tracking-widest ml-1">
                                    Full Name
                                </label>
                                <div className="bg-white dark:bg-[#141414] p-3 md:p-3.5 rounded-xl shadow-sm border border-[#3D3028]/10 dark:border-white/10 flex items-center gap-3 focus-within:ring-2 focus-within:ring-[#6B8E6D]/10 focus-within:border-[#6B8E6D]/30 transition-all">
                                    <User size={16} className="text-[#3D3028]/30 dark:text-[#F5F5F4]/30" />
                                    <input
                                        type="text"
                                        value={fullName}
                                        onChange={(e) => setFullName(e.target.value)}
                                        placeholder="John Doe"
                                        className="flex-1 bg-transparent outline-none text-sm text-[#3D3028] dark:text-[#F5F5F4] placeholder-[#3D3028]/20 dark:placeholder-[#F5F5F4]/25 font-medium"
                                    />
                                </div>
                            </div>

                            {/* Input Group: Username */}
                            <div className="space-y-1.5">
                                <label className="text-[10px] font-bold text-[#3D3028]/40 dark:text-[#F5F5F4]/40 uppercase tracking-widest ml-1">
                                    Username
                                </label>
                                <div className="bg-white dark:bg-[#141414] p-3 md:p-3.5 rounded-xl shadow-sm border border-[#3D3028]/10 dark:border-white/10 flex items-center gap-3 focus-within:ring-2 focus-within:ring-[#6B8E6D]/10 focus-within:border-[#6B8E6D]/30 transition-all">
                                    <AtSign size={16} className="text-[#3D3028]/30 dark:text-[#F5F5F4]/30" />
                                    <input
                                        type="text"
                                        value={username}
                                        onChange={(e) => setUsername(e.target.value)}
                                        placeholder="username"
                                        className="flex-1 bg-transparent outline-none text-sm text-[#3D3028] dark:text-[#F5F5F4] placeholder-[#3D3028]/20 dark:placeholder-[#F5F5F4]/25 font-medium"
                                    />
                                </div>
                            </div>

                            {/* Input Group: Website */}
                            <div className="space-y-1.5">
                                <label className="text-[10px] font-bold text-[#3D3028]/40 dark:text-[#F5F5F4]/40 uppercase tracking-widest ml-1">
                                    Website
                                </label>
                                <div className="bg-white dark:bg-[#141414] p-3 md:p-3.5 rounded-xl shadow-sm border border-[#3D3028]/10 dark:border-white/10 flex items-center gap-3 focus-within:ring-2 focus-within:ring-[#6B8E6D]/10 focus-within:border-[#6B8E6D]/30 transition-all">
                                    <Globe size={16} className="text-[#3D3028]/30 dark:text-[#F5F5F4]/30" />
                                    <input
                                        type="url"
                                        value={website}
                                        onChange={(e) => setWebsite(e.target.value)}
                                        placeholder="https://your-site.com"
                                        className="flex-1 bg-transparent outline-none text-sm text-[#3D3028] dark:text-[#F5F5F4] placeholder-[#3D3028]/20 dark:placeholder-[#F5F5F4]/25 font-medium"
                                    />
                                </div>
                            </div>

                            {/* Read-Only: Email */}
                            <div className="space-y-1.5 opacity-60 pointer-events-none">
                                <label className="text-[10px] font-bold text-[#3D3028]/40 dark:text-[#F5F5F4]/40 uppercase tracking-widest ml-1">
                                    Email Address
                                </label>
                                <div className="bg-[#F8F5F1] dark:bg-[#141414] p-3 md:p-3.5 rounded-xl border border-[#3D3028]/5 dark:border-white/10 flex items-center gap-3">
                                    <Mail size={16} className="text-[#3D3028]/30 dark:text-[#F5F5F4]/30" />
                                    <span className="flex-1 text-[#3D3028]/60 dark:text-[#F5F5F4]/60 text-sm font-medium">{user?.email}</span>
                                </div>
                            </div>

                            <div className="pt-6 space-y-3">
                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full bg-[#6B8E6D] hover:bg-[#5a7a5c] text-white py-3.5 rounded-xl font-bold uppercase tracking-widest text-xs shadow-lg shadow-[#6B8E6D]/20 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
                                >
                                    {loading ? <Loader2 size={16} className="animate-spin" /> : 'Save Changes'}
                                </button>

                                {/* Admin Button - Only visible to admin users */}
                                {user?.role === 'admin' && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onNavigate?.('admin');
                                        }}
                                        className="w-full py-3.5 bg-[#3D3028] dark:bg-white/10 text-[#F9F7F2] rounded-xl font-bold uppercase tracking-widest text-[10px] shadow-lg hover:bg-[#2C1810] dark:hover:bg-white/20 transition-colors flex items-center justify-center gap-2"
                                    >
                                        <LayoutDashboard size={14} />
                                        Admin Panel
                                    </button>
                                )}

                                <button
                                    type="button"
                                    onClick={() => setShowLogoutConfirm(true)}
                                    className="w-full py-3.5 text-[#3D3028]/40 dark:text-[#F5F5F4]/50 hover:text-[#B91C1C] dark:hover:text-red-400 font-bold uppercase tracking-widest text-[10px] transition-colors"
                                >
                                    Sign Out
                                </button>

                                {isNativeApp && (
                                    <div className="pt-4 mt-4 border-t border-[#3D3028]/10 dark:border-white/10 space-y-2">
                                        <div className="flex items-center justify-between gap-3">
                                            <div className="text-left">
                                                <p className="text-[10px] font-bold uppercase tracking-widest text-[#3D3028]/40 dark:text-[#F5F5F4]/40">
                                                    App Update
                                                </p>
                                                <p className="text-xs text-[#3D3028]/70 dark:text-[#F5F5F4]/70">
                                                    {otaResult?.status === 'update-ready'
                                                        ? `Update ready (${otaResult.remoteVersion?.slice(0, 10)})`
                                                        : otaResult?.status === 'up-to-date'
                                                            ? `Up to date (${otaResult.currentVersion.slice(0, 10)})`
                                                            : otaResult?.status === 'error'
                                                                ? `Error: ${otaResult.error}`
                                                                : 'Check for app updates'}
                                                </p>
                                            </div>
                                            {otaResult?.status === 'update-ready' && otaResult.bundleId ? (
                                                <button
                                                    type="button"
                                                    onClick={() => void applyOtaUpdate(otaResult.bundleId!)}
                                                    className="px-3.5 py-2 rounded-xl bg-[#6B8E6D] hover:bg-[#5a7a5c] text-white text-[10px] font-bold uppercase tracking-widest"
                                                >
                                                    Update
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    disabled={otaChecking}
                                                    onClick={() => void handleCheckUpdates()}
                                                    className="px-3.5 py-2 rounded-xl bg-[#F8F5F1] dark:bg-[#141414] border border-[#3D3028]/10 dark:border-white/10 text-[#3D3028] dark:text-[#F5F5F4] text-[10px] font-bold uppercase tracking-widest flex items-center gap-1.5"
                                                >
                                                    <RefreshCw size={12} className={otaChecking ? 'animate-spin' : ''} />
                                                    {otaChecking ? 'Checking' : 'Check'}
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </form>

                        {/* --- OFFLINE STORAGE MANAGER --- */}
                        <div className="mt-10 pt-8 border-t border-[#3D3028]/10 dark:border-white/10 space-y-4">
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-lg bg-[#F8F5F1] dark:bg-[#141414] border border-[#3D3028]/10 dark:border-white/10 flex items-center justify-center text-[#6B8E6D]">
                                        <HardDrive size={16} />
                                    </div>
                                    <div>
                                        <h2 className="text-sm font-bold text-[#3D3028] dark:text-[#F5F5F4]">
                                            Offline Storage
                                        </h2>
                                        <p className="text-xs text-[#3D3028]/50 dark:text-[#F5F5F4]/50">
                                            {storageLoading && !storageStats
                                                ? 'Calculating...'
                                                : `${formatBytes(storageStats?.totalBookBytes ?? 0)} used • ${storageStats?.books.length ?? 0} ${storageStats?.books.length === 1 ? 'book' : 'books'}`}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => void loadStorageStats()}
                                        disabled={storageLoading}
                                        title="Refresh storage usage"
                                        className="p-2 rounded-xl bg-[#F8F5F1] dark:bg-[#141414] border border-[#3D3028]/10 dark:border-white/10 text-[#3D3028]/70 dark:text-[#F5F5F4]/70 hover:text-[#3D3028] dark:hover:text-white transition-colors"
                                    >
                                        <RefreshCw size={14} className={storageLoading ? 'animate-spin' : ''} />
                                    </button>
                                    {storageStats && storageStats.books.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setShowClearAllConfirm(true)}
                                            disabled={clearingAll}
                                            className="px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-[#B91C1C] dark:text-red-400 text-[10px] font-bold uppercase tracking-widest transition-colors"
                                        >
                                            Clear All
                                        </button>
                                    )}
                                </div>
                            </div>

                            {storageStats?.quotaBytes && storageStats.quotaBytes > 0 && (
                                <div className="space-y-1.5">
                                    <div className="h-1.5 w-full rounded-full bg-[#3D3028]/10 dark:bg-white/10 overflow-hidden">
                                        <div
                                            className="h-full rounded-full bg-[#6B8E6D] transition-all duration-500"
                                            style={{
                                                width: `${Math.min(100, Math.max(2, ((storageStats.usageBytes ?? storageStats.totalBookBytes) / storageStats.quotaBytes) * 100))}%`,
                                            }}
                                        />
                                    </div>
                                    <div className="flex justify-between text-[10px] text-[#3D3028]/40 dark:text-[#F5F5F4]/40 font-medium">
                                        <span>Books cache: {formatBytes(storageStats.totalBookBytes)}</span>
                                        <span>Device quota: {formatBytes(storageStats.quotaBytes)}</span>
                                    </div>
                                </div>
                            )}

                            {storageStats && storageStats.books.length === 0 ? (
                                <div className="p-4 rounded-xl bg-[#F8F5F1] dark:bg-[#141414] border border-[#3D3028]/5 dark:border-white/10 text-center">
                                    <p className="text-xs text-[#3D3028]/50 dark:text-[#F5F5F4]/50">
                                        No books cached offline yet. Books you open are saved here for offline reading.
                                    </p>
                                </div>
                            ) : (
                                <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                                    {storageStats?.books.map((cachedBook) => {
                                        const isClearing = clearingBookId === cachedBook.id;
                                        const coverSrc = cachedBook.coverUrl || cachedBook.coverImage;
                                        return (
                                            <div
                                                key={cachedBook.id}
                                                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#F8F5F1]/60 dark:bg-[#141414] border border-[#3D3028]/10 dark:border-white/10"
                                            >
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <div
                                                        className="w-9 h-12 rounded-md overflow-hidden shrink-0 flex items-center justify-center border border-[#3D3028]/10 dark:border-white/10"
                                                        style={{ backgroundColor: coverSrc ? undefined : cachedBook.color || '#6B8E6D' }}
                                                    >
                                                        {coverSrc ? (
                                                            <img src={coverSrc} alt={cachedBook.title} className="w-full h-full object-cover" />
                                                        ) : (
                                                            <BookOpen size={14} className="text-white/80" />
                                                        )}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-semibold text-[#3D3028] dark:text-[#F5F5F4] truncate">
                                                            {cachedBook.title}
                                                        </p>
                                                        <p className="text-[11px] text-[#3D3028]/50 dark:text-[#F5F5F4]/50 truncate">
                                                            {cachedBook.author || 'Unknown Author'}
                                                        </p>
                                                        <div className="flex items-center gap-2 mt-0.5">
                                                            <span className="text-[10px] font-bold text-[#6B8E6D]">
                                                                {formatBytes(cachedBook.bytes)}
                                                            </span>
                                                            {cachedBook.isLocalOnly && (
                                                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 font-semibold uppercase tracking-wider">
                                                                    Local only
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                <button
                                                    type="button"
                                                    disabled={isClearing || clearingAll}
                                                    onClick={() => void handleClearBookCache(cachedBook.id, cachedBook.title)}
                                                    title="Remove offline data"
                                                    className="p-2 rounded-lg text-[#3D3028]/40 dark:text-[#F5F5F4]/40 hover:text-[#B91C1C] dark:hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0 disabled:opacity-50"
                                                >
                                                    {isClearing ? (
                                                        <Loader2 size={15} className="animate-spin" />
                                                    ) : (
                                                        <Trash2 size={15} />
                                                    )}
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </motion.div>
                </div>
            </div>

            {/* --- CLEAR ALL CACHE MODAL --- */}
            <AnimatePresence>
                {showClearAllConfirm && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setShowClearAllConfirm(false)}
                            className="absolute inset-0 bg-[#3D3028]/40 dark:bg-black/70 backdrop-blur-sm"
                        />
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            className="bg-white dark:bg-[#141414] dark:border dark:border-white/10 w-full max-w-sm rounded-2xl p-8 shadow-2xl relative z-10 text-center"
                        >
                            <h3 className="font-serif text-2xl text-[#3D3028] dark:text-[#F5F5F4] mb-2">Clear offline cache?</h3>
                            <p className="text-[#3D3028]/50 dark:text-[#F5F5F4]/50 text-sm mb-8">
                                This will free up {formatBytes(storageStats?.totalBookBytes ?? 0)} on your device. Books in your cloud library can be re-downloaded anytime.
                            </p>
                            <div className="flex flex-col gap-3">
                                <button
                                    type="button"
                                    disabled={clearingAll}
                                    onClick={() => void handleClearAllCache()}
                                    className="w-full py-3 bg-[#B91C1C] text-white rounded-xl font-bold uppercase text-[10px] tracking-widest shadow-lg hover:bg-[#991B1B] flex items-center justify-center gap-2 disabled:opacity-50"
                                >
                                    {clearingAll ? <Loader2 size={14} className="animate-spin" /> : 'Yes, Clear All'}
                                </button>
                                <button
                                    type="button"
                                    disabled={clearingAll}
                                    onClick={() => setShowClearAllConfirm(false)}
                                    className="w-full py-3 text-[#3D3028]/60 dark:text-[#F5F5F4]/60 hover:bg-[#3D3028]/5 dark:hover:bg-white/10 rounded-xl font-bold uppercase text-[10px] tracking-widest"
                                >
                                    Cancel
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* --- LOGOUT MODAL --- */}
            <AnimatePresence>
                {showLogoutConfirm && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setShowLogoutConfirm(false)}
                            className="absolute inset-0 bg-[#3D3028]/40 dark:bg-black/70 backdrop-blur-sm"
                        />
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            className="bg-white dark:bg-[#141414] dark:border dark:border-white/10 w-full max-w-sm rounded-2xl p-8 shadow-2xl relative z-10 text-center"
                        >
                            <h3 className="font-serif text-2xl text-[#3D3028] dark:text-[#F5F5F4] mb-2">Leaving so soon?</h3>
                            <p className="text-[#3D3028]/50 dark:text-[#F5F5F4]/50 text-sm mb-8">
                                Any unsaved changes will be lost.
                            </p>
                            <div className="flex flex-col gap-3">
                                <button
                                    onClick={() => signOut()}
                                    className="w-full py-3 bg-[#B91C1C] text-white rounded-xl font-bold uppercase text-[10px] tracking-widest shadow-lg hover:bg-[#991B1B]"
                                >
                                    Yes, Log Out
                                </button>
                                <button
                                    onClick={() => setShowLogoutConfirm(false)}
                                    className="w-full py-3 text-[#3D3028]/60 dark:text-[#F5F5F4]/60 hover:bg-[#3D3028]/5 dark:hover:bg-white/10 rounded-xl font-bold uppercase text-[10px] tracking-widest"
                                >
                                    Cancel
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </motion.div>
    );
};
import { create } from 'zustand';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { supabase } from '../lib/supabase';

const NATIVE_REDIRECT_URL = 'com.reharth.reader://login-callback';
let nativeAuthListenerRegistered = false;

interface User {
    id: string;
    email?: string;
    name?: string;
    avatar_url?: string;
    created_at?: string;
    role?: string;
}

interface AuthState {
    user: User | null;
    loading: boolean;
    isAuthenticated: boolean;
    signIn: (email: string, password?: string) => Promise<void>;
    signUp: (email: string, password?: string, name?: string) => Promise<void>;
    signInWithProvider: (provider: 'google' | 'github') => Promise<void>;
    signOut: () => Promise<void>;
    checkSession: () => Promise<void>;
    resetPassword: (email: string) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
    user: null,
    loading: true,
    isAuthenticated: false,

    signIn: async (email, password) => {
        set({ loading: true });
        try {
            if (!password) {
                // Magic Link Flow
                const { error } = await supabase.auth.signInWithOtp({
                    email,
                    options: {
                        emailRedirectTo: window.location.origin
                    }
                });
                if (error) throw error;
                alert('Check your email for the login link!');
                set({ loading: false });
            } else {
                // Password Flow
                const { data, error } = await supabase.auth.signInWithPassword({ email, password });
                if (error) throw error;
                // data.user will be picked up by onAuthStateChange listener
            }

        } catch (error: any) {
            console.error('Login failed', error);
            set({ loading: false });
            throw error; // Re-throw to handle in UI
        }
    },

    signUp: async (email, password, name) => {
        set({ loading: true });
        try {
            const { data, error } = await supabase.auth.signUp({
                email,
                password: password || 'password123', // Default if magic link used, but ideally password required
                options: {
                    data: {
                        full_name: name,
                    }
                }
            });

            if (error) throw error;

            // If Supabase is configured to not required email confirmation, 
            // data.session will be present and onAuthStateChange will handle it.
            // If it is required, we still set loading to false.
            set({ loading: false });
            // data.user will be picked up by onAuthStateChange listener

        } catch (error: any) {
            console.error('Signup failed', error);
            set({ loading: false });
            throw error;
        }
    },

    signInWithProvider: async (provider) => {
        set({ loading: true });
        try {
            if (Capacitor.isNativePlatform()) {
                const { data, error } = await supabase.auth.signInWithOAuth({
                    provider: provider,
                    options: {
                        redirectTo: NATIVE_REDIRECT_URL,
                        skipBrowserRedirect: true,
                        queryParams: {
                            access_type: 'offline',
                            prompt: 'consent',
                        },
                    }
                });
                if (error) throw error;
                if (data?.url) {
                    await Browser.open({ url: data.url });
                }
            } else {
                const { error } = await supabase.auth.signInWithOAuth({
                    provider: provider,
                    options: {
                        redirectTo: window.location.origin,
                        queryParams: {
                            access_type: 'offline',
                            prompt: 'consent',
                        },
                    }
                });
                if (error) throw error;
            }
        } catch (error: any) {
            console.error('Provider login failed', error);
            set({ loading: false });
            throw error;
        }
    },

    signOut: async () => {
        set({ loading: true });
        try {
            await supabase.auth.signOut();
            set({ user: null, isAuthenticated: false, loading: false });
        } catch (error) {
            console.error('Sign out failed', error);
            set({ loading: false });
        }
    },

    resetPassword: async (email) => {
        set({ loading: true });
        try {
            const { error } = await supabase.auth.resetPasswordForEmail(email, {
                redirectTo: window.location.origin,
            });
            if (error) throw error;
            set({ loading: false });
        } catch (error: any) {
            console.error('Password reset failed', error);
            set({ loading: false });
            throw error;
        }
    },

    checkSession: async () => {
        set({ loading: true });

        // Get initial session
        const { data: { session } } = await supabase.auth.getSession();

        if (session?.user) {
            const user = {
                id: session.user.id,
                email: session.user.email,
                name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0],
                avatar_url: session.user.user_metadata?.avatar_url,
                created_at: session.user.created_at,
                role: session.user.user_metadata?.role || session.user.app_metadata?.role,
            };
            set({ user, isAuthenticated: true, loading: false });
        } else {
            set({ user: null, isAuthenticated: false, loading: false });
        }

        // Listen for native deep-link OAuth callbacks
        if (Capacitor.isNativePlatform() && !nativeAuthListenerRegistered) {
            nativeAuthListenerRegistered = true;

            CapApp.addListener('appUrlOpen', async ({ url }) => {
                if (!url.startsWith(NATIVE_REDIRECT_URL)) return;

                try {
                    await Browser.close().catch(() => {});

                    const parsed = new URL(url);
                    const code = parsed.searchParams.get('code');

                    if (code) {
                        const { error } = await supabase.auth.exchangeCodeForSession(code);
                        if (error) throw error;
                        return;
                    }

                    const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
                    const accessToken = hashParams.get('access_token');
                    const refreshToken = hashParams.get('refresh_token');

                    if (accessToken && refreshToken) {
                        const { error } = await supabase.auth.setSession({
                            access_token: accessToken,
                            refresh_token: refreshToken,
                        });
                        if (error) throw error;
                    }
                } catch (err) {
                    console.error('Failed to handle native OAuth callback', err);
                    set({ loading: false });
                }
            });

            Browser.addListener('browserFinished', async () => {
                const { data: { session: currentSession } } = await supabase.auth.getSession();
                if (!currentSession) {
                    set({ loading: false });
                }
            });
        }

        // Listen for changes
        supabase.auth.onAuthStateChange((_event, session) => {
            if (session?.user) {
                const user = {
                    id: session.user.id,
                    email: session.user.email,
                    name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0],
                    avatar_url: session.user.user_metadata?.avatar_url,
                    created_at: session.user.created_at,
                    role: session.user.user_metadata?.role || session.user.app_metadata?.role,
                };
                set({ user, isAuthenticated: true, loading: false });
            } else {
                set({ user: null, isAuthenticated: false, loading: false });
            }
        });
    }
}));

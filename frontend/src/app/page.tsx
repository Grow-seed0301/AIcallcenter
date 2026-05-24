'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';

export default function Home() {
  const router = useRouter();
  const { user, init } = useAuthStore();

  useEffect(() => {
    init();
  }, []);

  useEffect(() => {
    if (user) {
      router.replace(user.role === 'operator' ? '/operator' : '/admin');
    } else {
      router.replace('/login');
    }
  }, [user]);

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="animate-pulse text-gray-400">読み込み中...</div>
    </div>
  );
}

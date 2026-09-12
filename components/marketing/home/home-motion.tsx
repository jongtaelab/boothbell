'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { mountHome } from './motion';
export function HomeMotion({ children }: {
    children: ReactNode;
}) {
    const root = useRef<HTMLDivElement>(null);
    useEffect(() => { if (root.current)
        return mountHome(root.current); }, []);
    return <div ref={root} className="boothbell-home no-js">{children}</div>;
}

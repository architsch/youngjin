import { useId } from "react";

// Lit, a glossy green shaded as if round (see ChatVoiceButton).
export default function MicrophoneIcon({lit = false}: {lit?: boolean})
{
    // Fit for url(#...), whatever form React gives its ids.
    const id = "mic" + useId().replace(/\W/g, "");
    if (!lit)
        return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" className="w-full h-full">
            <rect x="8.75" y="2.5" width="6.5" height="12" rx="3.25" fill="currentColor" stroke="none"/>
            <path d="M5.25 11.25a6.75 6.75 0 0 0 13.5 0"/>
            <line x1="12" y1="18" x2="12" y2="21.25"/>
        </svg>;
    return <svg viewBox="0 0 24 24" fill="none" strokeLinecap="round" className="w-full h-full">
        <defs>
            <linearGradient id={`${id}head`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#14532d"/>
                <stop offset="0.28" stopColor="#4ade80"/>
                <stop offset="0.5" stopColor="#22c55e"/>
                <stop offset="0.8" stopColor="#15803d"/>
                <stop offset="1" stopColor="#052e16"/>
            </linearGradient>
            <linearGradient id={`${id}stand`} gradientUnits="userSpaceOnUse" x1="0" y1="11" x2="0" y2="21.5">
                <stop offset="0" stopColor="#4ade80"/>
                <stop offset="1" stopColor="#15803d"/>
            </linearGradient>
        </defs>
        {/* The stand as a tube: a dark edge, its body, and the light along its upper side. */}
        <path d="M5.25 11.25a6.75 6.75 0 0 0 13.5 0" stroke="#14532d" strokeWidth="3.1"/>
        <line x1="12" y1="18" x2="12" y2="21.25" stroke="#14532d" strokeWidth="3.1"/>
        <path d="M5.25 11.25a6.75 6.75 0 0 0 13.5 0" stroke={`url(#${id}stand)`} strokeWidth="2.1"/>
        <line x1="12" y1="18" x2="12" y2="21.25" stroke={`url(#${id}stand)`} strokeWidth="2.1"/>
        <path d="M5.85 11.25a6.15 6.15 0 0 0 12.3 0" stroke="#dcfce7" strokeWidth="0.6" opacity="0.75"/>
        <line x1="11.6" y1="18.6" x2="11.6" y2="20.9" stroke="#dcfce7" strokeWidth="0.6" opacity="0.75"/>
        <rect x="8.75" y="2.5" width="6.5" height="12" rx="3.25" fill={`url(#${id}head)`} stroke="#14532d" strokeWidth="0.7"/>
        <rect x="10" y="4" width="1.4" height="6.5" rx="0.7" fill="#f0fdf4" opacity="0.85"/>
    </svg>;
}

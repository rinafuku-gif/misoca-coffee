"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import Image from "next/image";
import homeContent from "@content/pages/home.json";

const { hero } = homeContent;
const slides = hero.slides;

const SLIDE_DURATION = 6000;

export function HeroSlideshow() {
  const [current, setCurrent] = useState(0);
  const [progress, setProgress] = useState(0);

  const goToSlide = useCallback((index: number) => {
    setCurrent(index);
    setProgress(0);
  }, []);

  useEffect(() => {
    const progressInterval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          setCurrent((c) => (c + 1) % slides.length);
          return 0;
        }
        return prev + 100 / (SLIDE_DURATION / 50);
      });
    }, 50);

    return () => clearInterval(progressInterval);
  }, [current]);

  return (
    <section className="relative h-screen min-h-[600px] overflow-hidden">
      {/* Slideshow Background with Ken Burns */}
      <AnimatePresence initial={false}>
        <motion.div
          key={current}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1.5, ease: "easeInOut" }}
          className="absolute inset-0"
        >
          <motion.div
            initial={{ scale: 1.0 }}
            animate={{ scale: 1.15 }}
            transition={{ duration: 6, ease: "linear" }}
            className="absolute inset-0"
          >
            <Image
              src={slides[current].src}
              alt={slides[current].alt}
              fill
              className="object-cover"
              priority={current === 0}
              sizes="100vw"
              quality={90}
            />
          </motion.div>
        </motion.div>
      </AnimatePresence>

      {/* Gradient Overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/30 to-black/10" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/20 to-transparent" />

      {/* Content */}
      <div className="relative z-10 h-full flex items-center">
        <div className="max-w-7xl mx-auto px-6 md:px-8 w-full">
          <div className="max-w-3xl">
            <motion.h1
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 1.2, delay: 0.3, ease: [0.25, 0.46, 0.45, 0.94] }}
              className="font-serif text-2xl md:text-4xl lg:text-5xl font-light text-white leading-[1.6] tracking-wider mb-12"
            >
              <span className="block">{hero.headingLine1}</span>
              <span className="block mt-2 md:mt-3">{hero.headingLine2}</span>
            </motion.h1>

            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 1, delay: 0.7, ease: [0.25, 0.46, 0.45, 0.94] }}
              className="mb-16"
            >
              <p className="text-sm md:text-base text-white/70 leading-[2] tracking-[0.1em] font-light">
                {hero.subtitleLine1}
              </p>
              <p className="text-sm md:text-base text-white/55 leading-[2] tracking-[0.1em] font-light mt-1">
                {hero.subtitleLine2}
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 1, delay: 1.0, ease: [0.25, 0.46, 0.45, 0.94] }}
              className="flex flex-col sm:flex-row items-start gap-4"
            >
              <Link
                href={hero.primaryCtaHref}
                className="inline-flex items-center gap-3 border border-white/40 text-white text-xs tracking-[0.2em] px-8 py-4 hover:bg-white/15 transition-all duration-500"
              >
                <span>{hero.primaryCtaLabel}</span>
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </Link>
              <Link
                href={hero.secondaryCtaHref}
                className="inline-flex items-center gap-3 border border-white/25 text-white/70 text-xs tracking-[0.2em] px-8 py-4 hover:bg-white/10 hover:text-white transition-all duration-500"
              >
                <span>{hero.secondaryCtaLabel}</span>
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </Link>
            </motion.div>
          </div>
        </div>
      </div>

      {/* Progress Bar at bottom */}
      <div className="absolute bottom-0 left-0 right-0 z-10">
        <div className="max-w-7xl mx-auto px-6 md:px-8 pb-10">
          <div className="flex items-center gap-3">
            {slides.map((_, i) => (
              <button
                key={i}
                onClick={() => goToSlide(i)}
                className="group relative flex min-h-11 flex-1 flex-col justify-end"
                aria-label={`スライド ${i + 1}`}
              >
                <div className="h-[2px] w-full overflow-hidden bg-white/20">
                  <motion.div
                    className="h-full bg-white/80"
                    initial={{ width: "0%" }}
                    animate={{
                      width:
                        i === current
                          ? `${progress}%`
                          : i < current
                            ? "100%"
                            : "0%",
                    }}
                    transition={{ duration: 0.05, ease: "linear" }}
                  />
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

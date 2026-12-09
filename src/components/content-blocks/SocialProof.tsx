import React from 'react'
import Image from 'next/image'
import { Raw } from '@/components/Raw'

type SocialProofItem = {
  src: string
  title: string
  height?: number
  width?: number
}
type SocialProofProps = { title?: string; items?: SocialProofItem[] }

export const SocialProof: React.FC<{ socialProof: SocialProofProps }> = ({
  socialProof,
}) => {
  const { title, items = [] } = socialProof || {}
  if (!items || items.length === 0) return null
  return (
    <div className="flex flex-col justify-between lg:flex-row gap-2 mt-6 py-8 pb-4 md:pb-8">
      {title && (
        <div className="px-6 md:pl-0 max-w-[300px] text-sm text-gray-600">
          <Raw>{title}</Raw>
        </div>
      )}
      <div className="mt-8 grid w-full min-w-0 grid-cols-3 items-center justify-items-center gap-x-4 gap-y-6 px-6 pb-4 md:flex md:w-auto md:snap-x md:snap-mandatory md:flex-row md:justify-start md:gap-16 md:overflow-x-auto md:scroll-smooth md:px-1 md:pb-0 lg:mt-0 lg:snap-none">
        {items.map((item, idx) => (
          <div
            key={`social-proof-${idx}`}
            className="flex min-w-0 items-center justify-center md:shrink-0 md:snap-start"
          >
            <Image
              src={`/assets/${item.src}`}
              alt={item.title}
              height={item.height || 32}
              width={item.width || 80}
              className="h-auto max-w-full object-contain md:max-w-none"
            />
          </div>
        ))}
      </div>
    </div>
  )
}

export default SocialProof

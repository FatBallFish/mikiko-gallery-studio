import { useEffect, useState } from 'react'
import { creationReuseEvent } from '../media/mediaCreationNavigation'
import { parseUserHashState } from '../../routeState'
import type { CreationMediaMode } from './videoDraft'
import { StudioCreationWorkbench } from '../../studio/StudioCreationWorkbench'

export function CreationPage({
  initialTaskId,
  initialMedia,
  initialAssetId: _initialAssetId,
  videoCreationEnabled: _videoCreationEnabled = false,
}: {
  initialTaskId?: string
  initialMedia?: CreationMediaMode
  initialAssetId?: string
  videoCreationEnabled?: boolean
}) {
  const [reuseRevision, setReuseRevision] = useState(0)

  useEffect(() => {
    const onReuse = () => {
      const entry = parseUserHashState(window.location.hash)
      if (entry.media === 'video' || entry.media === 'image') {
        setReuseRevision((v) => v + 1)
      }
    }
    window.addEventListener(creationReuseEvent, onReuse)
    return () => window.removeEventListener(creationReuseEvent, onReuse)
  }, [])

  return (
    <StudioCreationWorkbench
      key={reuseRevision}
      initialTaskId={initialTaskId}
      initialMedia={initialMedia}
    />
  )
}

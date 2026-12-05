import { Camera, Globe, Link2, Trash2, UploadCloud } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { type Action } from '../../hooks/useAction'
import {
  removeWorkspaceLogo,
  updateWorkspaceBranding,
  uploadWorkspaceLogo,
} from '../../services/workspace/workspace.api'
import type { Workspace } from '../../types/workspace'
import { ACCEPTED_IMAGE_TYPES, normalizeSquareImage } from '../../utils/image'
import { workspaceOrigin } from '../../utils/url'
import { ColorSwatchPicker, LIST_COLORS } from '../lists/ColorSwatchPicker'

export function WorkspaceBrandingCard({ data, action }: { data: Workspace; action: Action }) {
  const logoInputRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(data.workspace.name)
  const [slug, setSlug] = useState(data.workspace.slug ?? '')
  const [publicUrl, setPublicUrl] = useState(data.workspace.publicUrl ?? '')
  const [brandColor, setBrandColor] = useState(data.workspace.brandColor ?? LIST_COLORS[0]!)
  const [draggingLogo, setDraggingLogo] = useState(false)

  useEffect(() => {
    setName(data.workspace.name)
    setSlug(data.workspace.slug ?? '')
    setPublicUrl(data.workspace.publicUrl ?? '')
    setBrandColor(data.workspace.brandColor ?? LIST_COLORS[0]!)
  }, [data.workspace.name, data.workspace.slug, data.workspace.publicUrl, data.workspace.brandColor])

  const effectiveOrigin = publicUrl.trim().replace(/\/+$/, '') || workspaceOrigin(data.workspace)
  const cleanSlug = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '')
  const previewUrl = `${effectiveOrigin}${cleanSlug ? `/w/${cleanSlug}` : ''}/your-work`

  async function handleLogoFile(file: File | undefined) {
    if (!file) return
    if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
      action.setFeedback('Please choose a PNG, JPEG, WebP, or GIF image for the site logo.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      action.setFeedback('Site logo must be 5 MB or smaller.')
      return
    }
    const processed = await normalizeSquareImage(file, 256, 'logo')
    await action.run(() => uploadWorkspaceLogo(processed), 'Workspace logo updated.')
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) return
    await action.run(
      () =>
        updateWorkspaceBranding({
          name: name.trim(),
          slug: cleanSlug || undefined,
          publicUrl: publicUrl.trim() || null,
          brandColor,
        }),
      'Workspace URL and branding saved.',
    )
  }

  return (
    <section className="card panel stack">
      <div className="row">
        <div className="section-title">
          <Globe size={18} />
          <h2>Site URL &amp; Branding</h2>
        </div>
        <span className="pill">Workspace Site</span>
      </div>

      <p className="muted">
        Customize your workspace URL slug, optional custom public domain for share &amp; invite links, and brand logo.
      </p>

      {/* Site Logo Upload */}
      <div
        className="row item"
        style={{
          alignItems: 'center',
          borderStyle: draggingLogo ? 'dashed' : 'solid',
          borderColor: draggingLogo ? 'var(--blue)' : undefined,
          background: draggingLogo ? 'var(--blue-50)' : undefined,
        }}
        onDragOver={event => {
          event.preventDefault()
          setDraggingLogo(true)
        }}
        onDragLeave={() => setDraggingLogo(false)}
        onDrop={event => {
          event.preventDefault()
          setDraggingLogo(false)
          void handleLogoFile(event.dataTransfer.files?.[0])
        }}
      >
        <div className="actions" style={{ gap: 12 }}>
          <div style={{ position: 'relative' }}>
            {data.workspace.logoUrl ? (
              <img
                src={data.workspace.logoUrl}
                alt={data.workspace.name}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 10,
                  objectFit: 'cover',
                  border: '0.5px solid var(--line)',
                  background: 'var(--white)',
                }}
              />
            ) : (
              <span
                className="brand-icon"
                style={{ width: 44, height: 44, borderRadius: 10, background: brandColor, fontSize: 16, fontWeight: 800 }}
              >
                {(name.trim()[0] ?? 'W').toUpperCase()}
              </span>
            )}
            <button
              type="button"
              className="icon"
              aria-label="Upload workspace logo"
              onClick={() => logoInputRef.current?.click()}
              style={{
                position: 'absolute',
                right: -5,
                bottom: -5,
                width: 22,
                minWidth: 22,
                height: 22,
                minHeight: 22,
                borderRadius: '50%',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <Camera size={11} />
            </button>
          </div>
          <div>
            <strong style={{ fontSize: 13 }}>Workspace logo</strong>
            <small>Shown in the sidebar and sign-in screen.</small>
          </div>
        </div>

        <div className="actions" style={{ gap: 6 }}>
          <input
            ref={logoInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            hidden
            onChange={event => {
              const picked = event.target.files?.[0]
              event.target.value = ''
              void handleLogoFile(picked)
            }}
          />
          <button type="button" disabled={action.pending} onClick={() => logoInputRef.current?.click()}>
            <UploadCloud size={14} /> {data.workspace.logoUrl ? 'Change' : 'Upload'}
          </button>
          {data.workspace.logoUrl && (
            <button
              type="button"
              className="ghost danger"
              aria-label="Remove workspace logo"
              disabled={action.pending}
              onClick={() => void action.run(() => removeWorkspaceLogo(), 'Workspace logo removed.')}
            >
              <Trash2 size={14} /> Remove
            </button>
          )}
        </div>
      </div>

      <form className="stack" onSubmit={save}>
        <div className="form-grid">
          <label>
            Workspace name *
            <input
              required
              maxLength={200}
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Acme Product"
            />
          </label>
          <label>
            Custom URL slug
            <input
              maxLength={48}
              value={slug}
              onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              placeholder="acme-product"
            />
          </label>
        </div>

        <label>
          Custom Public Base URL (optional)
          <input
            type="url"
            maxLength={255}
            value={publicUrl}
            onChange={e => setPublicUrl(e.target.value)}
            placeholder="https://tasks.yourcompany.com"
          />
          <small className="muted">
            Used when copying share links &amp; generating team invitations. Leave blank to use this browser’s origin.
          </small>
        </label>

        <div className="item actions" style={{ gap: 8, background: 'var(--surface-3)', fontSize: 12 }}>
          <Link2 size={14} color="var(--blue)" />
          <span className="muted">Site URL preview:</span>
          <code style={{ fontWeight: 600, color: 'var(--ink)', overflowWrap: 'anywhere' }}>{previewUrl}</code>
        </div>

        <ColorSwatchPicker value={brandColor} onChange={setBrandColor} />

        <button type="submit" className="primary" disabled={action.pending || !name.trim()}>
          Save URL &amp; branding
        </button>
      </form>
    </section>
  )
}

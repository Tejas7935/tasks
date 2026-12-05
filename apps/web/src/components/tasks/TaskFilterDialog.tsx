import { useState } from 'react'
import { issueTypeLabels, issueTypes, priorities } from '../../constants/task'
import { type Action } from '../../hooks/useAction'
import { deleteFilter, saveFilter } from '../../services/workspace/workspace.api'
import { type Filters, type IssueType } from '../../types/tasks'
import { type Workspace } from '../../types/workspace'
import { titleCase } from '../../utils/format'
import { Dialog } from '../common/Dialog'
import { Feedback } from '../common/Feedback'
import { SelectField } from '../ui/SelectField'

export function TaskFilterDialog({ data, filters, query, updateFilter, applyFilter, action, close }: {
  data: Workspace; filters: Filters; query: string; updateFilter: (patch: Filters) => void;
  applyFilter: (filters: Filters) => void; action: Action; close: () => void;
}) {
  const [filterName, setFilterName] = useState('')
  return (
    <Dialog title="Filter issues" close={close}>
      <div className="stack">
        <label>Search in this view<input value={filters.q ?? ''} onChange={event => updateFilter({ q: event.target.value })} /></label>
        <label>
          Issue type
          <SelectField
            ariaLabel="Issue type"
            value={filters.issueType ?? ''}
            clearable
            clearLabel="All issue types"
            options={issueTypes.map(type => ({ value: type, label: issueTypeLabels[type] }))}
            onChange={value => updateFilter({ issueType: (value || undefined) as IssueType | undefined })}
          />
        </label>
        <label>
          Status
          <SelectField
            ariaLabel="Status"
            value={filters.statusId ?? ''}
            clearable
            clearLabel="All statuses"
            options={data.statuses.map(status => ({ value: status.id, label: status.name, color: status.color }))}
            onChange={value => updateFilter({ statusId: value || undefined })}
          />
        </label>
        <label>
          Priority
          <SelectField
            ariaLabel="Priority"
            value={filters.priority ?? ''}
            clearable
            clearLabel="All priorities"
            options={priorities.map(priority => ({ value: priority, label: titleCase(priority) }))}
            onChange={value => updateFilter({ priority: value || undefined })}
          />
        </label>
        <label>Tag<input value={filters.tag ?? ''} onChange={event => updateFilter({ tag: event.target.value || undefined })} /></label>
        <div className="row">
          <label className="grow">Save filter as<input value={filterName} onChange={event => setFilterName(event.target.value)} /></label>
          <button disabled={!filterName.trim()} onClick={() => void action.run(() => saveFilter(filterName, { ...filters, q: query || filters.q }), 'Filter saved.')}>Save filter</button>
        </div>
        {data.filters.map(saved => (
          <div className="row" key={saved.id}>
            <button onClick={() => { applyFilter(saved.filters); close() }}>{saved.name}</button>
            <button onClick={() => void action.run(() => deleteFilter(saved.id), 'Filter removed.')}>Remove</button>
          </div>
        ))}
        <Feedback value={action.feedback} />
        <button className="primary" onClick={close}>Done</button>
      </div>
    </Dialog>
  )
}

import { describe, expect, it } from 'vitest'
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SearchField } from './SearchField'

describe('SearchField', () => {
  it('clears the query and keeps focus in the field', async () => {
    const user = userEvent.setup()
    function Harness() {
      const [value, setValue] = useState('')
      return (
        <SearchField
          label="搜索动作"
          placeholder="输入动作名称"
          value={value}
          onChange={setValue}
        />
      )
    }
    render(<Harness />)

    const input = screen.getByRole('searchbox', { name: '搜索动作' })
    await user.type(input, '提踵')
    expect(screen.getByRole('button', { name: '清除搜索动作' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: '清除搜索动作' }))
    expect(input).toHaveValue('')
    expect(input).toHaveFocus()
  })
})

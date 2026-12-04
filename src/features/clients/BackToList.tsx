import { Link } from 'react-router-dom'
import { ChevronRightIcon } from '../../components/icons'
import { WIDE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery'
import styles from './clients.module.css'

/** 폰 화면에서만 '거래처 목록'으로 돌아가는 링크 (넓은 화면은 목록이 옆에 있음) */
export default function BackToList() {
  const wide = useMediaQuery(WIDE_QUERY)
  if (wide) return null
  return (
    <Link to="/clients" className={styles.back}>
      <ChevronRightIcon size={18} style={{ transform: 'rotate(180deg)' }} />
      거래처 목록
    </Link>
  )
}

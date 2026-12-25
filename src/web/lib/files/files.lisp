(define-mode 'files-mode
  :label "Files"
  :touch-row '(files-up files-refresh files-new-file files-make-directory
               files-toggle-hidden files-sort files-filter))

(define-key files-mode-map "n" 'files-next)
(define-key files-mode-map "<down>" 'files-next)
(define-key files-mode-map "p" 'files-previous)
(define-key files-mode-map "<up>" 'files-previous)
(define-key files-mode-map "RET" 'files-open)
(define-key files-mode-map "f" 'files-open)
(define-key files-mode-map "^" 'files-up)
(define-key files-mode-map "DEL" 'files-up)
(define-key files-mode-map "g" 'files-refresh)
(define-key files-mode-map "m" 'files-mark)
(define-key files-mode-map "u" 'files-unmark)
(define-key files-mode-map "U" 'files-unmark-all)
(define-key files-mode-map "t" 'files-toggle-marks)
(define-key files-mode-map "D" 'files-delete)
(define-key files-mode-map "R" 'files-rename)
(define-key files-mode-map "C" 'files-copy)
(define-key files-mode-map "+" 'files-make-directory)
(define-key files-mode-map "N" 'files-new-file)
(define-key files-mode-map "." 'files-toggle-hidden)
(define-key files-mode-map "s" 'files-sort)
(define-key files-mode-map "/" 'files-filter)

(global-set-key "C-x d" 'open-directory)
(global-set-key "C-x C-j" 'files-jump)

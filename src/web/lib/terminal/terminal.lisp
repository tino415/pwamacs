(define-mode 'terminal-mode
  :label "Terminal"
  :isolated t
  :touch-row '("ESC" "TAB" "C-c" "C-d" "<up>" "<down>" "<left>" "<right>"
               "C-r" "C-l" "C-z" terminal-paste))

(let ((map (make-keymap 'terminal-ctl-x-map ctl-x-map)))
  (define-key map "C-x" 'terminal-send-ctl-x)
  (define-key map "M-x" 'execute-extended-command)
  (define-key terminal-mode-map "C-x" map))

(global-set-key "C-x t" 'terminal)
